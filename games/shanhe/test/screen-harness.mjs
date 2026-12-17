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
const COLORS = Object.fromEntries(['bg', 'paper', 'ink', 'muted', 'line', 'edge', 'green', 'owned', 'deep', 'mint', 'gold', 'light', 'red', 'sand', 'grass', 'hill', 'river'].map(key => [key, `#${key}`])); // from 065: edge, the line of an outline button on the paper panel of a dialog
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
// cost list next to it, the reason a battle ended and where a text of two lines breaks (atMarks; from 055 with it
// atClauses, byClauses and reminder, where a text breaks by its clauses; from 056 with connectNote, where the page breaks the
// reason under the button of the server campaign).
// They are brought in by their lines so a script without them still loads here and fails inside
// the tests that need them; cost lists are printed with real names and amounts, as a player reads
// them, and the reason is the real one the page shows, not a stand-in. The first two are one line
// each; the others are several, taken whole from their signature to the line that closes them.
const lines = source.split('\n');
const helpers = lines.filter(line => /^  private (networkReminder|costs)\(/.test(line)).join('\n')
  + (source.match(/  private battleReason\([\s\S]*?\n  \}\n/) ?? [''])[0]
  + (source.match(/  private atMarks\([\s\S]*?\n  \}\n/) ?? [''])[0]
  + (source.match(/  private (?:atClauses|byClauses|reminder|connectNote)\([\s\S]*?\n  \}\n/g) ?? []).join('');
for (const mark of ['  private header() {', '  private footer() {', '  private dialog() {', '  private networkPage() {', '  private codeInput(',
  '  private battleMap() {', '  private archives() {', '  private ledgerDialog() {', '  private policyDialog() {']) {
  assert.ok(block.includes(mark), `${mark.trim()} is inside the screen code`);
}
const canvas = source.match(/const W = (\d+), H = (\d+);\nconst ORDER_PANEL_HEIGHT = (\d+), ORDER_FEEDBACK_Y = (\d+);/);
assert.ok(canvas, 'canvas and order panel constants found in the game script');
export const [WIDTH, HEIGHT, ORDER_PANEL_HEIGHT, ORDER_FEEDBACK_Y] = canvas.slice(1).map(Number);
const colorNames = [...source.match(/const C = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map(match => match[1]);
for (const key of colorNames) assert.ok(COLORS[key], `recorder knows the colour ${key}`);
// Engine classes the room code field creates. From 052 they keep what the page leaves on them — the input's box and position,
// and for each of its two labels its text, size, alignments and overflow — for the engine lays them out by its own rule
// (roomCodeInput below); until 051 they were only created, never laid out.
// From 053: the engine's HTML input for an edit box (edit-box-impl.ts of Creator 3.8.8, the web). An element under the container
// of the canvas, at the container's bottom and 2 CSS pixels from its left, as wide and high as the edit box in design units,
// moved by a matrix that scales it to the page and carries it to where the edit box is drawn. _updateMatrix is the engine's
// arithmetic for an edit box that stands straight in the canvas; what it reads of the window is given in ENGINE_TERMS (below).
// The element's rect on the window is read from the matrix as the browser lays the element out: its origin is the bottom-left
// corner, which the scale leaves where it is.
class HtmlInput {
  constructor(terms, world, size, anchor) {
    this.terms = terms; this.world = world; this.size = size; this.anchor = anchor;
    this._edTxt = { style: { transform: '', webkitTransform: '', left: '2px', width: `${size[0]}px`, height: `${size[1]}px`, type: 'text', textTransform: 'none' } }; // the element, as the engine keeps it (its type and text-transform as _init leaves them)
    this._delegate = null; this._inputMode = undefined; this._inputFlag = undefined;
  }
  _updateInputType() {
    // From 054: _updateInputType of the engine, as far as the input for the room code meets it — an input, not a text area, not a
    // password. Run when the element is shown (_showDom), and once only for a mode and a flag: type "text", and text-transform
    // "uppercase" where the flag is INITIAL_CAPS_ALL_CHARACTERS (the engine: "capitalize" for INITIAL_CAPS_WORD, "none" otherwise).
    const { inputFlag, inputMode } = this._delegate;
    if (this._inputMode === inputMode && this._inputFlag === inputFlag) return;
    this._inputMode = inputMode; this._inputFlag = inputFlag;
    this._edTxt.style.type = inputFlag === RoomCodeBox.InputFlag.PASSWORD ? 'password' : 'text';
    this._edTxt.style.textTransform = inputFlag === RoomCodeBox.InputFlag.INITIAL_CAPS_ALL_CHARACTERS ? 'uppercase' : inputFlag === RoomCodeBox.InputFlag.INITIAL_CAPS_WORD ? 'capitalize' : 'none';
  }
  _updateMatrix() {
    const { scale, dpr, viewport: [viewX, viewY], centre: [centreX, centreY] } = this.terms;
    const [wx, wy] = this.world, [w, h] = this.size, [anchorX, anchorY] = this.anchor;
    // The corner of the box opposite the anchor: −anchorX × width and −anchorY × height from where the node stands.
    const [boxX, boxY] = [wx - anchorX * w, wy - anchorY * h];
    const unit = scale / dpr; // the scale of the view, divided by the device pixel ratio the engine keeps to
    // The camera turns nothing: the translation becomes the centre of the view, the rows are scaled and the translation is not;
    // the viewport is added in device pixels; then the box is multiplied in, scaled. The last number is written negated.
    const tx = centreX + viewX / dpr + unit * boxX, ty = centreY + viewY / dpr + unit * boxY;
    const { style } = this._edTxt;
    style.transform = style.webkitTransform = `matrix(${unit},0,0,${unit},${tx},${-ty})`;
  }
  rect(window) { // on the window, in CSS pixels, as getBoundingClientRect gives it
    const { style } = this._edTxt, m = style.transform.slice(7, -1).split(',').map(Number), w = Number(style.width.slice(0, -2)), h = Number(style.height.slice(0, -2));
    const [left, bottom] = [Number(style.left.slice(0, -2)) + m[4], window[1] + m[5]];
    return { x: left, y: bottom - h * m[3], w: w * m[0], h: h * m[3] };
  }
}
const engineOwn = HtmlInput.prototype._updateMatrix; // as the engine writes it, before the page's righter is made on the class
let askedOf = null; // the window the element being laid out was made for: what the page's righter asks for, each time it runs
class Transform { setContentSize(width, height) { this.size = [width, height]; } setAnchorPoint(x, y) { this.anchor = [x, y]; } }
class TextLabel {
  static HorizontalAlign = { CENTER: 1, LEFT: 0, RIGHT: 2 }; static VerticalAlign = { TOP: 0, CENTER: 1, BOTTOM: 2 }; static Overflow = { NONE: 0, CLAMP: 1, SHRINK: 2 };
}
// The engine's EditBox as far as the input for the room code meets it (edit-box.ts of Creator 3.8.8). An edit box is made with
// the input mode ANY; a text label given to it is laid out at once — set to the top and made to wrap while the mode is ANY —
// and a mode set later only turns wrapping on or off again: the label keeps the alignment it was left then. Read on the 052
// export: the label of the code held 0 (top), that of the placeholder 1. Until 052 this class was only created.
class RoomCodeBox {
  static InputMode = { ANY: 0, SINGLE_LINE: 6 };
  // From 054: the flags of the engine (ui/editbox/types.ts), and the flag an edit box is made with.
  static InputFlag = { PASSWORD: 0, SENSITIVE: 1, INITIAL_CAPS_WORD: 2, INITIAL_CAPS_SENTENCE: 3, INITIAL_CAPS_ALL_CHARACTERS: 4, DEFAULT: 5 };
  static _EditBoxImpl = HtmlInput;
  _string = ''; _inputMode = RoomCodeBox.InputMode.ANY; _inputFlag = RoomCodeBox.InputFlag.DEFAULT; _textLabel = null; _placeholderLabel = null;
  get string() { return this._string; }
  set string(value) { this._string = value; this._updateString(value); }
  get inputMode() { return this._inputMode; }
  set inputMode(mode) { if (this._inputMode === mode) return; this._inputMode = mode; this._updateTextLabel(); this._updatePlaceholderLabel(); }
  // From 054: as the engine's setter does — the flag is kept, and the string is given to the label again, in capitals where the flag
  // says so (_updateString, _updateLabelStringStyle); nothing is done while there is no label.
  get inputFlag() { return this._inputFlag; }
  set inputFlag(flag) { if (this._inputFlag === flag) return; this._inputFlag = flag; this._updateString(this._string); }
  _updateString(text) { if (!this._textLabel) return; this._textLabel.string = text ? (this._inputFlag === RoomCodeBox.InputFlag.INITIAL_CAPS_ALL_CHARACTERS ? text.toUpperCase() : text) : ''; }
  get textLabel() { return this._textLabel; }
  set textLabel(label) { if (this._textLabel === label) return; this._textLabel = label; if (label) this._updateTextLabel(); }
  get placeholderLabel() { return this._placeholderLabel; }
  set placeholderLabel(label) { if (this._placeholderLabel === label) return; this._placeholderLabel = label; if (label) this._updatePlaceholderLabel(); }
  _updateTextLabel() {
    const label = this._textLabel;
    if (!label) return;
    if (this._inputMode === RoomCodeBox.InputMode.ANY) { label.verticalAlign = TextLabel.VerticalAlign.TOP; label.enableWrapText = true; } else label.enableWrapText = false;
  }
  _updatePlaceholderLabel() {
    const label = this._placeholderLabel;
    if (label) label.enableWrapText = this._inputMode === RoomCodeBox.InputMode.ANY;
  }
}
class TestNode {
  constructor(name) { this.name = name; this.children = []; this.active = true; this.layer = 0; this.isValid = true; this.handlers = []; this.parts = []; this.position = [0, 0, 0]; }
  addChild(child) { this.children.push(child); }
  destroy() { this.destroyed = true; }
  setPosition(x, y, z) { this.position = [x, y, z]; }
  addComponent(Type) { const part = new Type(); part.node = this; this.parts.push(part); return part; }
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
// From 053: the two functions the page adds for the engine's HTML input are outside the screen code. They are taken whole from
// the script, types stripped, and made here with the engine's EditBox for their argument.
const righters = ['rightHtmlInputMatrix', 'rightHtmlInputsOfTheEngine'].map(name => source.match(new RegExp(`export function ${name}\\([\\s\\S]*?\\n\\}\\n`))?.[0].replaceAll('export function', 'function') ?? '');
export const { rightHtmlInputMatrix, rightHtmlInputsOfTheEngine } = righters.every(Boolean)
  ? new Function('EditBox', `${stripTypeScriptTypes(righters.join('\n'))}\nreturn { rightHtmlInputMatrix, rightHtmlInputsOfTheEngine };`)(RoomCodeBox)
  : {};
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
  const controls = new Map(), labels = new Map(), styles = new Map(), texts = [], rectangles = [], lines = [], circles = [], polygons = [], engine = [], actions = [], switches = [], saved = [], retried = [], sent = [];
  let drawn = 0; // everything is numbered as it is drawn
  const ctx = {
    state: clone(state), tab: 'home', selected: 'farm', region: 0, siteId: 'r1-bandit', tactic: 'steady', hits: [], root: null, ready: true,
    online: false, serverView: null, saveError: '', toast: '', toastTime: 0, netError: '', netBusy: false, busy: null, paused: false, modal: '', auto: false,
    profile: { archives: [], loadouts: {} }, profileDurable: false, unreadable: false, chroniclePage: 'regions', policyChoice: 'civil', ledgerRegion: -1,
    battleHelpPage: 0, archiveIndex: 0, archiveView: 'summary', draftPage: 'army', draft: null, editingCode: false, roomCode: '',
    selectedSquad: 'a1', battleNode: 'center', battleUnit: 'militia', battleRecruitCount: 5,
    windowSmall: false, windowDismissed: false,
    clock: 0, node: { layer: 0, addChild() {} }, layer: { addChild(child) { engine.push(child); } }, currentLayer: 'Page',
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
    // From 052: everything is numbered as it is drawn, and the lines, circles and polygons are kept by the box they cover — a line
    // with its width, a circle by its diameter, a polygon by its points — for what is drawn over what.
    rect: (x, y, w, h, fill = '') => rectangles.push({ kind: 'rect', x, y, w, h, fill, layer: ctx.currentLayer, order: drawn++ }), // from 054: with its fill
    line: (points, color, width = 2) => {
      const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
      lines.push({ kind: 'line', points, color, width, x: Math.min(...xs) - width / 2, y: Math.min(...ys) - width / 2, w: Math.max(...xs) - Math.min(...xs) + width, h: Math.max(...ys) - Math.min(...ys) + width, layer: ctx.currentLayer, order: drawn++ });
    },
    circle: (x, y, r, fill, stroke) => circles.push({ kind: 'circle', x: x - r, y: y - r, w: 2 * r, h: 2 * r, r, fill, stroke, layer: ctx.currentLayer, order: drawn++ }),
    poly: (points, fill) => {
      const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
      polygons.push({ kind: 'poly', points, fill, x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), layer: ctx.currentLayer, order: drawn++ });
    },
    // From 052: the alignment is kept too, for where the drawn lines of a text begin (drawnWidth in text-fit.mjs).
    text: (value, x, y, size, color, w, align = 'left', h = size * 1.5) => { texts.push({ value, x, y, w, h, size, color, align, lineHeight: lineHeightOf(size, h), layer: ctx.currentLayer, order: drawn++ }); },
    makeLayer: name => { ctx.currentLayer = name; },
    button: (id, label, x, y, w, h, run, style, enabled = true) => {
      labels.set(id, label); styles.set(id, style); ctx.hits.push({ id, x, y, w, h, run, enabled, layer: ctx.currentLayer }); // from 054: the style is kept with the label; from 065: the layer it is drawn on
    },
    hit: (id, x, y, w, h, run) => { ctx.hits.push({ id, x, y, w, h, run, enabled: true }); },
  };
  Object.assign(ctx, pages, setup);
  const view = { ctx, controls, texts, rectangles, lines, circles, polygons, engine, actions, switches, saved, retried, sent,
    draw() {
      controls.clear(); texts.length = 0; rectangles.length = 0; lines.length = 0; circles.length = 0; polygons.length = 0; engine.length = 0; drawn = 0; ctx.hits = []; ctx.currentLayer = 'Page';
      pages.render.call(ctx);
      // The live hit list is the truth: an overlay clears it, so page actions behind a dialog are gone.
      for (const entry of ctx.hits) controls.set(entry.id, { ...entry, label: labels.get(entry.id), style: styles.get(entry.id) });
      return view;
    } };
  return view.draw();
}
// How the engine lays out the two labels of the input for the room code, read in the engine built with 051 (EditBox:
// _updateLabelPosition and _updateTextLabel): each label is given the box of the input, 2 narrower on the left, and set at the
// top-left corner of the input, 2 to the right; the text of a single-line input does not wrap. A label whose overflow is None —
// the engine's default — takes the size of its text instead, and so it stands where the label stands: top-left, as the builds
// 012 to 051 drew the code and the placeholder; the width it takes is that of its text and its height 50.4, for a label of
// 27 and for one of 32 alike (read on the 051 export by room-input-probe.py). In the page's coordinates: the input's box, and for
// each of its labels the box its text is drawn in. The engine is not run here: the readings and the pictures of the build are
// what count, this only reads the page as the engine leaves it. From 053 the alignment a label holds is the one the engine left
// on it (RoomCodeBox above): the code typed was read at the top of the input on the 052 export while this model, fed the page of
// 052, read its label's box in the middle.
export function roomCodeInput(view) {
  const input = view.engine.find(node => node.name === 'RoomCodeInput');
  assert.ok(input, 'the input for the room code is drawn');
  const [box, edit] = [Transform, RoomCodeBox].map(Type => input.parts.find(part => part instanceof Type));
  assert.ok(box && edit && edit.textLabel && edit.placeholderLabel, 'the input has its box, its text and its placeholder');
  const [w, h] = box.size, x = input.position[0] + WIDTH / 2 - w / 2, y = HEIGHT / 2 - input.position[1] - h / 2;
  const labels = [[edit.string, edit.textLabel], [edit.placeholderLabel.string, edit.placeholderLabel]].map(([value, label]) => {
    const { fontSize: size, horizontalAlign, verticalAlign } = label, overflow = label.overflow ?? TextLabel.Overflow.NONE;
    const [tw, th] = [lineWidth(value, size, FONTS[0][1]), 50.4];
    const [bw, bh] = overflow === TextLabel.Overflow.NONE ? [tw, th] : [w - 2, h];
    const { anchor = [0.5, 0.5] } = label.node.parts.find(part => part instanceof Transform);
    const left = x + 2 - anchor[0] * bw, top = y + (anchor[1] - 1) * bh; // the label's anchor stands at the top-left corner of the input, 2 to the right
    return { value, overflow,
      x: left + (horizontalAlign === TextLabel.HorizontalAlign.CENTER ? (bw - tw) / 2 : horizontalAlign === TextLabel.HorizontalAlign.RIGHT ? bw - tw : 0),
      y: top + (verticalAlign === TextLabel.VerticalAlign.CENTER ? (bh - th) / 2 : 0), w: tw, h: th };
  });
  return { x, y, w, h, labels };
}
// What the engine reads of the window when it places its HTML input (edit-box-impl.ts), at the three windows 052 read it on the
// 052 export (evidence/online/players-eye-052/ink/readings/<run>/receipt.json): the window in CSS pixels; the scale of the view in
// device pixels per design unit (view.getScaleX); the device pixel ratio the engine keeps to — the window's, up to 2 (the window
// of the third is at 3) —; the viewport of the canvas in device pixels (view.getViewportRect); the centre of the visible area in
// design units (visibleRect.center), half the visible size.
export const ENGINE_TERMS = {
  desktop: { window: [1280, 900], scale: 0.533175355450237, dpr: 1, viewport: [432, 0, 415.8767772511848, 900], centre: [390, 844] },
  touch: { window: [360, 640], scale: 0.3791469194312796, dpr: 1, viewport: [32, 0, 295.7345971563981, 640], centre: [390, 844] },
  phone: { window: [360, 800], scale: 0.9230769230769231, dpr: 2, viewport: [0, 21, 720, 1558.1538461538462], centre: [390, 844] },
};
// Where the engine's HTML input for the room code lies on the window, in CSS pixels, at a window of ENGINE_TERMS: as the engine
// places it (righted false) and with the page's righter made on it, as the page makes it when it loads. The box of the input and
// the place of the code's text on the window come with them, read from the page as roomCodeInput reads it. The element is
// centred in the canvas by the page's SHOW_ALL: the centre of the viewport is the centre of the window.
export function htmlInputOf(view, terms, { righted = true } = {}) {
  const input = view.engine.find(node => node.name === 'RoomCodeInput');
  const { window: [width, height], scale, dpr, viewport: [viewX, viewY, viewW, viewH], centre: [centreX, centreY] } = terms, unit = scale / dpr;
  const shown = roomCodeInput(view);
  const onWindow = box => ({ x: viewX / dpr + viewW / dpr / 2 + unit * (box.x - centreX), y: height - viewY / dpr - viewH / dpr / 2 - unit * (centreY - box.y), w: unit * box.w, h: unit * box.h });
  const box = input.parts.find(part => part instanceof Transform);
  const element = new RoomCodeBox._EditBoxImpl(terms, input.position, [shown.w, shown.h], box.anchor ?? [0.5, 0.5]);
  if (righted) assert.equal(rightHtmlInputsOfTheEngine(RoomCodeBox, () => askedOf.scale / askedOf.dpr, () => ({ x: askedOf.centre[0], y: askedOf.centre[1] })), true, 'the page rights the HTML input of the engine');
  // As the engine leaves it is the engine's own method, whatever was made on the class since; with the righter it is the method as
  // the class holds it now. On the page the righter asks the view itself each time it runs, as it is asked of the window here.
  askedOf = terms;
  (righted ? element._updateMatrix() : engineOwn.call(element));
  // From 054: the element is shown as the engine shows it when the input has the focus (_showDom: the type and the text-transform
  // of the element are set there, by the mode and the flag of the edit box), and says both.
  const edit = input.parts.find(part => typeof part.inputFlag === 'number');
  element._delegate = edit; element._updateInputType();
  return { box: onWindow(shown), code: onWindow(shown.labels[0]), element: element.rect([width, height]), transform: element._edTxt.style.transform, left: Number(element._edTxt.style.left.slice(0, -2)),
    shownAs: [element._edTxt.style.type, element._edTxt.style.textTransform], inputFlag: edit.inputFlag };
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
