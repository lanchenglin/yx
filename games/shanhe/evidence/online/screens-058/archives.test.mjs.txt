import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { RESOURCE_KEYS, SITES, UNITS, newGame, encodeSave, decodeSave, power } from '../assets/Rules.ts';
import {
  EXPEDITION_RULES, sealArchive, validateArchive, emptyLoadout,
  validateLoadout, assessLoadout, setLoadoutAmount,
} from '../assets/Archives.ts';
import { completeCampaign } from './campaign-helper.mjs';
import { storageMessages } from './storage-messages.mjs';
import { lineWidth, FONTS } from './font-widths.mjs';
import { renderedSize } from './text-fit.mjs';
import * as networkStatus from '../assets/NetworkClient.ts';

const STORAGE = storageMessages();
// The page's f (the amounts of the header, with their thousands separator). Until 057 the editor was given String in its place.
const f = (n) => Math.floor(n).toLocaleString('en-US');
const clone = value => structuredClone(value);
// A text as its sentence, whatever lines the page broke it into (from 055).
const unbroken = value => String(value).replaceAll('\n', '');
// Each route is replayed at most once per process; returned fixtures are detached.
const campaigns = new Map();
function campaign(route = 'siege', mineLast = false) {
  const key = `${route}:${mineLast}`;
  if (!campaigns.has(key)) {
    let beforeFinal;
    let firstRegion;
    const won = completeCampaign({ route, mineLast, observe(state) {
      if (Object.keys(state.owned).length === 7) firstRegion = clone(state);
      if (Object.keys(state.owned).length === 41) beforeFinal = clone(state);
    } });
    campaigns.set(key, { won, beforeFinal, firstRegion });
  }
  return clone(campaigns.get(key));
}
function archive(route = 'siege', id = route) { return sealArchive(campaign(route).won, id); }
function assertDeepFrozen(value) {
  if (value === null || typeof value !== 'object') return;
  assert.equal(Object.isFrozen(value), true);
  for (const entry of Object.values(value)) assertDeepFrozen(entry);
}
function selected(a, army = {}, resources = {}) {
  const result = clone(emptyLoadout(a));
  Object.assign(result.army, army);
  Object.assign(result.resources, resources);
  return validateLoadout(a, result);
}
function rejectsMutations(value, mutations, validate) {
  for (const mutation of mutations) {
    const bad = clone(value);
    mutation(bad);
    assert.throws(() => validate(bad), undefined, mutation.toString());
  }
}

// Run the real archive editor with drawing/transport adapters, not a fabricated
// game controller. Browser checks separately cover visible disabled interactions.
async function archiveEditor(room, online = true, withArchive = true) {
  const a = archive(), draft = selected(a, { archer: 5 }, { food: 100 });
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('  private archives() {'), source.indexOf('  private ledgerDialog() {'))
    .replace('private archives()', 'function archives()');
  assert.ok(section.startsWith('  function archives() {'));
  // The editor breaks its line of reasons at a mark with the page's atMarks (049), which measures as the engine
  // does with the canvas of a browser: here with the widths of the font the game is played in, as
  // test/screen-harness.mjs gives the page its measure. From 055 the notice and the band of a failed save are broken by the
  // page's byClauses (atMarks, else atClauses): render() is run on this editor below, and asks for them. A page is given every
  // helper it has not — one that returns the text, and a byClauses that is atMarks —: the page before 049 has none, and the one
  // before 055 has atMarks alone. The last declaration of a name wins, so the page's own stand where it has them.
  const helpers = ['function atMarks(text) { return text; } function atClauses(text) { return text; } function byClauses(text) { return this.atMarks(text); }',
    ...(source.match(/  private (?:atMarks|atClauses|byClauses)\([\s\S]*?\n  \}\n/g) ?? [])].join('\n');
  const { atMarks, atClauses, byClauses } = new Function('measureText',
    `${stripTypeScriptTypes(helpers.replaceAll('private ', 'function '))}; return { atMarks, atClauses, byClauses };`)((text, size) => lineWidth(text, size, FONTS[0][1]));
  const dependencies = { ...networkStatus, RESOURCE_KEYS, UNITS, emptyLoadout, assessLoadout, EXPEDITION_RULES,
    C: { ink: '', paper: '', muted: '', deep: '' }, f, measureText: (text, size) => lineWidth(text, size, FONTS[0][1]),
    RESOURCE_NAMES: { food: '粮食', wood: '木材', stone: '石料', iron: '铁锭', gold: '银两' } };
  const draw = new Function(...Object.keys(dependencies), `${stripTypeScriptTypes(section)}; return archives;`)(...Object.values(dependencies));
  const buttons = new Map(), labels = [], sent = [], rectangles = [], textBoxes = [];
  const ctx = { online, serverView: { room }, profile: { archives: [a], loadouts: { [a.id]: draft } },
    selectedArchive: () => (withArchive ? a : undefined), profileDurable: true, archiveView: 'loadout', draftPage: 'army', draft, state: { owned: {} },
    section: () => {}, atMarks, atClauses, byClauses, currentLayer: 'Page', castle: () => {}, resourceIcon: () => {},
    rect: (x, y, w, h) => rectangles.push({ x, y, w, h, layer: ctx.currentLayer }),
    text: (value, x, y, size, color, w, align, h) => { labels.push(value); textBoxes.push({ value, x, y, w, h }); },
    render: () => {}, persist: () => {},
    notice: value => labels.push(value), sendServer: value => sent.push(value), saveError: '', toast: '', netError: '', netBusy: false,
    networkReminder() { return this.online && !!this.netError && !this.netBusy; },
    button: (id, label, x, y, w, h, run, style, enabled = true) => buttons.set(id, { label, x, y, w, h, run, enabled }) };
  ctx.archives = () => draw.call(ctx);
  draw.call(ctx);
  return { ctx, buttons, labels, sent, rectangles, textBoxes };
}
// From 058: what the player owns under a stepper of the loadout editor is written as the header of the page writes the same amount —
// with its thousands separator — where that fits the line of 104. The largest storehouse (a hall and a granary of the sixth level)
// holds 11,400 of a kind, and “拥有 11,400” is 105.5 wide at 20 in Noto Sans SC — the engine would draw it at 19 —; so from ten
// thousand on the digits stand as they are. Until 057 the line was plain at every amount (“拥有 6500” under a header of “6,500”).
// The editor is run with the campaign's own archive, and its five lines are read; each must stand at 20.
test('what the player owns under a stepper is written as the header writes it', async () => {
  const panel = await archiveEditor(null, false);
  Object.assign(panel.ctx, { archiveView: 'loadout', draftPage: 'resources' });
  panel.textBoxes.length = 0; panel.labels.length = 0;
  panel.ctx.archives();
  const owned = panel.textBoxes.filter(box => box.value.startsWith('拥有 '));
  assert.deepEqual(owned.map(box => box.value), ['拥有 6,500', '拥有 883', '拥有 6,500', '拥有 3,682', '拥有 6,500']);
  for (const box of owned) assert.deepEqual([box.w, box.h, renderedSize(box.value, box.w, box.h, 20, 28)], [104, 28, 20], `${box.value}: its line holds it at 20`);
});

// The line itself, as the page writes it, for amounts no archive of the tests owns (a save is checked by its ledger, and none is made
// here that would hold five digits): the expression of the page is taken from its source and read with the page's f and the measure of
// the tests. Every amount must come out with its separator where the line holds it, and stand at 20.
test('the line of what the player owns keeps its separator only where the line holds it', async () => {
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const lines = [...source.matchAll(/const ownedText = (.*);\n/g)].map(match => match[1]);
  assert.equal(lines.length, 1, 'the expression of the line is in the page, once');
  const measure = (text, size) => lineWidth(text, size, FONTS[0][1]);
  const line = owned => new Function('measureText', 'f', 'owned', `return ${lines[0]};`)(measure, f, owned);
  const expected = new Map([[0, '拥有 0'], [5, '拥有 5'], [999, '拥有 999'], [1000, '拥有 1,000'], [1250, '拥有 1,250'], [6500, '拥有 6,500'],
    [9999, '拥有 9,999'], [10000, '拥有 10000'], [11400, '拥有 11400']]);
  for (const [amount, value] of expected) {
    assert.equal(`拥有 ${line(amount)}`, value, `${amount}`);
    assert.equal(renderedSize(value, 104, 28, 20, 28), 20, `${value}: its line holds it at 20`);
  }
});

test('ready and playing rooms lock archive edits before server submission', async () => {
  for (const room of [
    { phase: 'waiting', side: 'a', players: [{ side: 'a', ready: true }] },
    { phase: 'playing', side: 'a', players: [{ side: 'a', ready: true }] },
  ]) {
    const panel = await archiveEditor(room);
    assert.equal(panel.buttons.get('save-loadout').enabled, false, `${room.phase}: save must be disabled`);
    assert.equal(panel.buttons.get('loadout:archer:plus').enabled, false);
    assert.equal(panel.buttons.get('loadout:archer:minus').enabled, false);
    assert.match(panel.buttons.get('save-loadout').label, /取消准备|对局结束/);
    assert.ok(panel.labels.some(s => /取消准备|对局结束/.test(s)));
    // Stale callbacks must also recheck current room state before sending.
    panel.buttons.get('save-loadout').run();
    assert.equal(panel.sent.length, 0);
  }
});
test('unready and ended rooms allow normal archive editing and saving', async () => {
  for (const room of [null,
    { phase: 'waiting', side: 'a', players: [{ side: 'a', ready: false }] },
    { phase: 'ended', side: 'a', players: [{ side: 'a', ready: true }] },
  ]) {
    const panel = await archiveEditor(room);
    assert.equal(panel.buttons.get('save-loadout').enabled, true);
    assert.equal(panel.buttons.get('loadout:archer:plus').enabled, true);
    assert.equal(panel.buttons.get('loadout:archer:minus').enabled, true);
    panel.buttons.get('save-loadout').run();
    assert.equal(panel.sent.length, 1);
    assert.equal(panel.sent[0].type, 'loadout');
  }
  const local = await archiveEditor({ phase: 'playing', side: 'a', players: [] }, false);
  assert.equal(local.buttons.get('save-loadout').enabled, true, 'local practice does not inherit an online lock');
});

test('room lock hint is side-specific, read-only and fails closed without membership', () => {
  const room = { code: 'ABCDEF', phase: 'waiting', side: 'b', battle: null,
    players: [{ side: 'a', ready: true, connected: true }, { side: 'b', ready: false, connected: true }] };
  const before = clone(room);
  assert.equal(networkStatus.loadoutLockReason(room), '', 'opponent readiness does not lock our draft');
  assert.deepEqual(room, before);
  room.side = 'a'; assert.match(networkStatus.loadoutLockReason(room), /取消准备/);
  room.players = []; assert.match(networkStatus.loadoutLockReason(room), /待同步/);
  room.phase = 'ended'; assert.equal(networkStatus.loadoutLockReason(room), '');
});
test('stale save and edit callbacks recheck newly observed room readiness', async () => {
  const room = { phase: 'waiting', side: 'a', players: [{ side: 'a', ready: false }] };
  const panel = await archiveEditor(room);
  const before = clone(panel.ctx.draft);
  assert.equal(panel.buttons.get('save-loadout').enabled, true);
  room.players[0].ready = true;
  panel.buttons.get('save-loadout').run();
  assert.equal(panel.sent.length, 0);
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('  private editDraft('), source.indexOf('  private archives() {'))
    .replace('private editDraft(', 'function editDraft(');
  const edit = new Function('loadoutLockReason', 'emptyLoadout', 'setLoadoutAmount',
    `${stripTypeScriptTypes(section)};return editDraft;`)(networkStatus.loadoutLockReason, emptyLoadout, setLoadoutAmount);
  edit.call(panel.ctx, panel.ctx.selectedArchive(), 'army', 'archer', 5);
  assert.deepEqual(panel.ctx.draft, before);
  room.players[0].ready = false;
  edit.call(panel.ctx, panel.ctx.selectedArchive(), 'army', 'archer', 5);
  assert.equal(panel.ctx.draft.army.archer, before.army.archer + 5);
});

test('archive feedback never covers save navigation or budget and lock guidance', async () => {
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('  private render() {'), source.indexOf('  private header() {'))
    .replace('private render()', 'function render()');
  class TestNode { constructor() { this.layer = 0; } }
  const render = new Function('Node', 'W', 'H', 'C', 'ORDER_PANEL_HEIGHT', 'ORDER_FEEDBACK_Y',
    `${stripTypeScriptTypes(section)};return render;`)(TestNode, 780, 1688, { bg: '', deep: '', paper: '', ink: '' }, 1400, 948);
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const [kind, message] of [['toast', '出征配置已保存至服务器。'], ['netError', '上一条指令结果未知，请重试原指令确认。'], ['saveError', STORAGE.failedWrite]]) {
    const room = { phase: 'waiting', side: 'a', players: [{ side: 'a', ready: true }] };
    const panel = await archiveEditor(room);
    Object.assign(panel.ctx, { ready: true, tab: 'archives', modal: '', paused: false, busy: null, netBusy: false,
      node: { layer: 0, addChild: () => {} }, header: () => {}, footer: () => {},
      makeLayer: name => { panel.ctx.currentLayer = name; } });
    panel.ctx[kind] = message;
    panel.buttons.clear(); panel.labels.length = 0; panel.rectangles.length = 0; panel.textBoxes.length = 0;
    render.call(panel.ctx);
    assert.ok(panel.labels.some(value => unbroken(value) === message), `${kind} must remain visible`);
    const text = panel.textBoxes.find(b => unbroken(b.value) === message);
    const surfaces = panel.rectangles.filter(r => r.x <= text.x && r.y <= text.y && r.x + r.w >= text.x + text.w && r.y + r.h >= text.y + text.h);
    assert.ok(surfaces.length, `${kind} has a feedback surface`);
    const feedback = surfaces.sort((a, b) => a.w * a.h - b.w * b.h)[0];
    for (const [id, button] of panel.buttons) {
      assert.equal(overlaps(feedback, button), false, `${kind} covers ${id}`);
    }
    const lock = panel.textBoxes.find(b => b.value === '编队已锁定，请先回房间取消准备');
    assert.ok(lock); assert.equal(overlaps(feedback, lock), false, `${kind} hides lock guidance`);
    if (kind === 'netError') {
      // The editor is full: its room shortcut yields to a full-height retry until the reminder is gone.
      const retry = panel.buttons.get('network-retry'); assert.ok(retry?.enabled);
      assert.ok(retry.w * 640 / 1688 >= 44 && retry.h * 640 / 1688 >= 44, 'retry keeps 44 CSS pixels in both directions');
      assert.equal(overlaps(retry, panel.buttons.get('save-loadout')), false);
      assert.equal(panel.buttons.has('loadout-to-room'), false, 'the room shortcut yields to the retry');
    } else assert.equal(panel.buttons.has('network-retry'), false, `${kind}: no retry without a network reminder`);
  }
});

test('normal-action 42 wins seal exact local summaries; 41, first region and capital without mine do not', () => {
  const { won, beforeFinal, firstRegion } = campaign('siege', true);
  assert.throws(() => sealArchive(firstRegion, 'first-region'), /42/);
  assert.equal(won.battles, 42);
  assert.equal(won.lastBattle.siteId, 'r6-mine');
  assert.equal(beforeFinal.won, false);
  assert.equal(Object.keys(beforeFinal.owned).length, 41);
  assert.ok(beforeFinal.owned['r6-capital']);
  assert.equal(beforeFinal.owned['r6-mine'], undefined);
  assert.throws(() => sealArchive(beforeFinal, 'unfinished'), /42/);
  assert.throws(() => sealArchive(newGame(), 'new'), /42/);
  assert.throws(() => sealArchive(beforeFinal.checkpoint.snapshot, 'checkpoint'));
  const a = sealArchive(won, 'mine-last');
  assert.deepEqual(Object.keys(a).sort(), ['schemaVersion', 'id', 'campaignId', 'verification', 'rulesVersion',
    'seed', 'day', 'completedSites', 'resources', 'army', 'buildings', 'policies', 'finalState'].sort());
  assert.equal(a.schemaVersion, 1);
  assert.equal(a.id, 'local:mine-last');
  assert.equal(a.verification, 'local-unverified');
  assert.equal(a.rulesVersion, 'm1-finite-1');
  for (const key of ['seed', 'day', 'resources', 'army', 'buildings', 'policies']) assert.deepEqual(a[key], won[key]);
  assert.deepEqual(a.completedSites, SITES.map(site => site.id).sort());
  assert.deepEqual(a.finalState, decodeSave(encodeSave(won)));
  assert.deepEqual(validateArchive(JSON.parse(JSON.stringify(a))), a);
});

test('sealing is deterministic for a campaign and detached/deep frozen without freezing the live state', () => {
  const { won } = campaign();
  const original = clone(won);
  const first = sealArchive(won, 'same-campaign');
  const second = sealArchive(won, 'same-campaign');
  assert.deepEqual(first, second);
  assert.notEqual(first, second);
  assert.notEqual(first.finalState, won);
  assert.notEqual(first.finalState.ledger.sources, won.ledger.sources);
  assert.notEqual(first.resources, won.resources);
  assert.notEqual(first.resources, first.finalState.resources);
  assertDeepFrozen(first);
  assert.equal(Object.isFrozen(won), false);
  assert.equal(Object.isFrozen(won.checkpoint.snapshot.ledger), false);
  assert.deepEqual(won, original);
  assert.throws(() => { first.resources.food--; }, TypeError);
  assert.throws(() => { first.finalState.army.siege = 0; }, TypeError);
  assert.throws(() => { first.finalState.ledger.sources.home.remaining.wood = 0; }, TypeError);
  assert.throws(() => { first.finalState.checkpoint.snapshot.logs.push('edit'); }, TypeError);
  assert.throws(() => { first.completedSites.reverse(); }, TypeError);
  won.resources.food--;
  won.army.siege = 0;
  won.checkpoint.snapshot.logs[0] = 'edit';
  assert.deepEqual(first.finalState, original);
  const input = clone(second);
  const rebuilt = validateArchive(input);
  assert.notEqual(rebuilt, input);
  assert.notEqual(rebuilt.finalState.checkpoint, input.finalState.checkpoint);
  input.finalState.logs[0] = 'edit';
  input.resources.food = 0;
  assert.deepEqual(rebuilt, second);
  assertDeepFrozen(rebuilt);
});

test('campaign IDs are bounded ASCII tokens and archive IDs are exclusively derived', () => {
  const { won } = campaign();
  for (const id of ['a', 'campaign-1_A', 'x'.repeat(64), 'constructor']) {
    const a = sealArchive(won, id);
    assert.equal(a.id, `local:${id}`);
    assert.deepEqual(validateArchive(a), a);
  }
  for (const id of ['', 'x'.repeat(65), '-start', '_start', 'a:b', 'a/b', '../a', 'x.y', '有字', 'x y', 'x\n', 1, null, undefined, {}]) {
    assert.throws(() => sealArchive(won, id));
  }
  rejectsMutations(archive(), [
    a => { a.id = 'server:trusted'; }, a => { a.id = 'local:other'; },
    a => { a.campaignId = 'other'; }, a => { a.campaignId = ''; },
  ], validateArchive);
});

test('every archive summary must match its final state, with canonical sorted complete IDs', () => {
  const a = archive();
  const other = archive('balanced');
  rejectsMutations(a, [
    x => { x.day++; }, x => { x.seed++; }, x => { x.rulesVersion = 'm1-other'; },
    x => { x.resources.food++; }, x => { x.army.siege++; }, x => { x.buildings.workshop++; },
    x => { x.policies['0'] = 'military'; }, x => { delete x.policies['0']; },
    x => { x.resources = clone(other.resources); }, x => { x.army = clone(other.army); },
    x => { x.finalState = clone(other.finalState); },
    x => { x.completedSites.pop(); }, x => { x.completedSites.push('unknown'); },
    x => { x.completedSites[0] = x.completedSites[1]; }, x => { x.completedSites.reverse(); },
    x => { delete x.completedSites[2]; }, x => { x.resources.diamonds = 0; },
    x => { x.army.dragon = 0; }, x => { x.buildings.castle = 0; }, x => { x.policies['6'] = 'civil'; },
    x => { delete x.army.militia; }, x => { delete x.resources.iron; },
    x => { x.completedSites = {}; }, x => { x.resources = []; },
  ], validateArchive);
});

test('unsupported schemas/source versions, malformed flags and invalid finite-rule states are rejected', () => {
  const a = archive();
  for (const value of [null, undefined, [], false, 1, 'archive']) assert.throws(() => validateArchive(value));
  rejectsMutations(a, [
    x => { x.schemaVersion = 2; }, x => { x.schemaVersion = '1'; }, x => { delete x.schemaVersion; },
    x => { x.verification = 'verified'; }, x => { x.verification = true; }, x => { delete x.verification; },
    x => { x.trusted = true; }, x => { x.ownerId = 'server-user'; },
    x => { x.finalState.version = 1; }, x => { x.finalState.version = 3; },
    x => { x.finalState.rulesVersion = 'future'; x.rulesVersion = 'future'; },
    x => { x.finalState.won = false; }, x => { x.finalState.won = 1; },
    x => { delete x.finalState.owned['r6-mine']; },
    x => { x.finalState.resources.food++; x.resources.food++; },
    x => { x.finalState.ledger.sources.home.budget.food++; },
    x => { x.finalState.lastBattle.won = 'true'; },
    x => { x.finalState.checkpoint.snapshot.won = true; },
    x => { x.finalState.seed = -1; x.seed = -1; }, x => { x.day = NaN; },
  ], validateArchive);
  for (const won of [false, 1, 'true', undefined]) {
    const state = campaign().won;
    state.won = won;
    assert.throws(() => sealArchive(state, 'bad'));
  }
});

test('untrusted prototypes/accessors are rejected before property reads on every public input path', () => {
  const a = archive();
  const l = emptyLoadout(a);
  let reads = 0;
  const poison = object => {
    Object.defineProperty(object, 'poison', { get() { reads++; throw new Error('getter invoked'); }, enumerable: true });
    return object;
  };
  for (const mutate of [
    x => poison(x), x => poison(x.resources), x => poison(x.finalState.checkpoint.snapshot.ledger),
    x => { Object.defineProperty(x, 'schemaVersion', { get() { reads++; return 1; }, enumerable: true }); },
    x => { Object.defineProperty(x, 'hidden', { get() { reads++; return 1; } }); },
    x => { Object.setPrototypeOf(x, { get schemaVersion() { reads++; return 1; } }); },
    x => { Object.setPrototypeOf(x.resources, { food: 6500 }); },
    x => { Object.setPrototypeOf(x.completedSites, {}); },
    x => { x.finalState.toJSON = () => { reads++; return {}; }; },
  ]) {
    const bad = clone(a); mutate(bad);
    assert.throws(() => validateArchive(bad));
    assert.throws(() => emptyLoadout(bad));
    assert.throws(() => validateLoadout(bad, l));
    assert.throws(() => assessLoadout(bad, l));
    assert.throws(() => setLoadoutAmount(bad, l, 'army', 'militia', 1));
  }
  for (const mutate of [
    x => poison(x), x => poison(x.army),
    x => { Object.defineProperty(x, 'version', { get() { reads++; return 1; }, enumerable: true }); },
    x => { Object.setPrototypeOf(x.resources, { food: 0 }); },
  ]) {
    const bad = clone(l); mutate(bad);
    assert.throws(() => validateLoadout(a, bad));
    assert.throws(() => assessLoadout(a, bad));
    assert.throws(() => setLoadoutAmount(a, bad, 'army', 'militia', 1));
  }
  const state = campaign().won;
  Object.defineProperty(state, 'won', { get() { reads++; return true; }, enumerable: true });
  assert.throws(() => sealArchive(state, 'bad'), /访问器/);
  assert.equal(reads, 0);
});

test('dangerous keys, cycles, non-JSON values, hidden fields and oversized trees cannot enter archives', () => {
  const a = archive();
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const bad = clone(a);
    Object.defineProperty(bad.finalState.ledger, key, { value: { polluted: true }, enumerable: true });
    assert.throws(() => validateArchive(bad));
    const l = clone(emptyLoadout(a));
    Object.defineProperty(l.resources, key, { value: 0, enumerable: true });
    assert.throws(() => validateLoadout(a, l));
  }
  for (const value of [undefined, () => 0, Symbol('x'), 1n, Infinity, NaN]) {
    const bad = clone(a); bad.extra = value;
    assert.throws(() => validateArchive(bad));
  }
  const cycle = clone(a); cycle.extra = cycle;
  assert.throws(() => validateArchive(cycle));
  const symbol = clone(a); symbol[Symbol('hidden')] = true;
  assert.throws(() => validateArchive(symbol));
  const hidden = clone(a); Object.defineProperty(hidden, 'id', { enumerable: false });
  assert.throws(() => validateArchive(hidden));
  const oversized = clone(a); oversized.extra = 'x'.repeat(200001);
  assert.throws(() => validateArchive(oversized));
  const wide = clone(a); wide.extra = Array(20001).fill(0);
  assert.throws(() => validateArchive(wide));
  const deep = clone(a); let nested = {}; for (let i = 0; i < 18; i++) nested = { nested };
  deep.extra = nested;
  assert.throws(() => validateArchive(deep));
  assert.equal({}.polluted, undefined);
  const nullPrototype = clone(a);
  Object.setPrototypeOf(nullPrototype, null);
  Object.setPrototypeOf(nullPrototype.resources, null);
  assert.deepEqual(validateArchive(nullPrototype), a);
});

test('drafts require exact known types and owned integer amounts and a single archive identity', () => {
  const a = archive();
  const empty = emptyLoadout(a);
  assert.deepEqual(Object.keys(empty), ['version', 'archiveId', 'army', 'resources']);
  assert.deepEqual(empty.army, { militia: 0, archer: 0, cavalry: 0, siege: 0 });
  assert.deepEqual(empty.resources, { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 });
  assertDeepFrozen(empty);
  for (const value of [null, undefined, false, 0, 'draft', []]) assert.throws(() => validateLoadout(a, value));
  rejectsMutations(empty, [
    x => { x.version = 2; }, x => { x.version = '1'; }, x => { delete x.version; },
    x => { x.archiveId = 'local:other'; }, x => { delete x.archiveId; },
    x => { x.army.dragon = 0; }, x => { x.resources.diamonds = 0; },
    x => { delete x.army.archer; }, x => { delete x.resources.iron; },
    x => { x.army = []; }, x => { x.resources = null; }, x => { x.ready = true; },
  ], value => validateLoadout(a, value));
  for (const amount of [-1, 0.5, NaN, Infinity, -Infinity, '1', null, undefined, true, {}, Number.MAX_SAFE_INTEGER + 1]) {
    for (const [kind, id] of [['army', 'militia'], ['resources', 'food']]) {
      const bad = clone(empty); bad[kind][id] = amount;
      assert.throws(() => validateLoadout(a, bad));
      assert.throws(() => setLoadoutAmount(a, empty, kind, id, amount));
    }
  }
  for (const kind of ['army', 'resources']) {
    for (const id of Object.keys(a[kind])) {
      assert.equal(setLoadoutAmount(a, empty, kind, id, a[kind][id])[kind][id], a[kind][id]);
      assert.throws(() => setLoadoutAmount(a, empty, kind, id, a[kind][id] + 1));
    }
  }
  assert.throws(() => setLoadoutAmount(a, empty, 'buildings', 'hall', 1));
  for (const id of ['constructor', '__proto__', 'prototype', 'dragon', 'food', {}, null]) {
    assert.throws(() => setLoadoutAmount(a, empty, 'army', id, 0));
  }
  assert.throws(() => setLoadoutAmount(a, empty, 'resources', 'militia', 0));
  const another = archive('siege', 'another');
  assert.throws(() => validateLoadout(another, empty), /跨档/);
  assert.throws(() => assessLoadout(another, empty), /跨档/);
  assert.throws(() => setLoadoutAmount(another, empty, 'army', 'militia', 1), /跨档/);
  const mutable = clone(empty);
  const detached = validateLoadout(a, mutable);
  mutable.army.militia = 1;
  assert.equal(detached.army.militia, 0);
  assertDeepFrozen(detached);
});

test('readiness needs troops, finite positive budgets and rounded-up minimum marching food', () => {
  const a = archive();
  const empty = assessLoadout(a, emptyLoadout(a));
  assert.equal(empty.ready, false);
  assert.equal(empty.weight, 0);
  assert.equal(empty.value, 0);
  assert.equal(empty.power, 0);
  assert.ok(empty.reasons.some(reason => reason.includes('兵员')));
  assert.equal(assessLoadout(a, selected(a, {}, { food: 50 })).ready, false);
  for (const troops of [1, 2, 3, 4, 5]) {
    const food = Math.ceil(troops / 2);
    const tooLittle = assessLoadout(a, selected(a, { siege: troops }, { food: food - 1 }));
    assert.equal(tooLittle.ready, false);
    assert.ok(tooLittle.reasons.some(reason => reason.includes('粮草')));
    const enough = assessLoadout(a, selected(a, { siege: troops }, { food }));
    assert.equal(enough.ready, true);
    assert.deepEqual(enough.reasons, []);
    assert.ok(enough.weight > 0 && enough.value > 0 && enough.power > 0);
  }
  const mixed = selected(a, { militia: 1, archer: 1, siege: 1 }, { food: 1 });
  assert.equal(assessLoadout(a, mixed).ready, false, 'food counts all troop types together');
  assert.equal(assessLoadout(a, setLoadoutAmount(a, mixed, 'resources', 'food', 2)).ready, true);
});

test('all unit and resource types have positive transport/value costs and immutable provisional limits', () => {
  assert.equal(EXPEDITION_RULES.version, 'm2-local-1');
  assert.equal(EXPEDITION_RULES.weightLimit, 800);
  assert.equal(EXPEDITION_RULES.valueLimit, 4000);
  assert.deepEqual(EXPEDITION_RULES.unitWeights, { militia: 2, archer: 3, cavalry: 6, siege: 12 });
  assert.deepEqual(EXPEDITION_RULES.unitValues, { militia: 8, archer: 13, cavalry: 24, siege: 50 });
  assertDeepFrozen(EXPEDITION_RULES);
  assert.throws(() => { EXPEDITION_RULES.unitWeights.militia = 0; }, TypeError);
  assert.throws(() => { EXPEDITION_RULES.resourceValues.gold = 0; }, TypeError);
  for (const unit of UNITS) {
    const a = archive(unit.id === 'cavalry' ? 'cavalry' : 'siege');
    const measured = assessLoadout(a, selected(a, { [unit.id]: 1 }));
    assert.equal(measured.weight, EXPEDITION_RULES.unitWeights[unit.id]);
    assert.ok(measured.value >= EXPEDITION_RULES.unitValues[unit.id]);
    assert.ok(Number.isSafeInteger(measured.value));
  }
  const a = archive();
  for (const key of RESOURCE_KEYS) {
    const measured = assessLoadout(a, selected(a, {}, { [key]: 10 }));
    assert.equal(measured.weight, 10);
    assert.equal(measured.value, 10 * ({ food: 1, wood: 1, stone: 1, iron: 3, gold: 2 }[key]));
    assert.equal(measured.power, 0);
  }
  const all = assessLoadout(a, selected(a, { militia: 1 }, { food: 1, wood: 2, stone: 3, iron: 4, gold: 5 }));
  assert.equal(all.weight, 17);
  assert.equal(all.value, Math.ceil(8 * 1.06) + 28);
});

test('transport/value boundaries are inclusive and over-budget owned drafts stay editable', () => {
  const a = archive();
  const atWeight = selected(a, { militia: 1 }, { food: 1, stone: 797 });
  assert.equal(assessLoadout(a, atWeight).weight, 800);
  assert.equal(assessLoadout(a, atWeight).ready, true);
  const overweight = setLoadoutAmount(a, atWeight, 'resources', 'stone', 798);
  const weightReport = assessLoadout(a, overweight);
  assert.equal(weightReport.ready, false);
  assert.equal(weightReport.weight, 801);
  assert.ok(weightReport.reasons.some(reason => reason.includes('重量')));
  assert.equal(assessLoadout(a, setLoadoutAmount(a, overweight, 'resources', 'stone', 797)).ready, true);

  const balanced = archive('balanced');
  const atValue = selected(balanced, { archer: 170 }, { food: 85, gold: 94 });
  const valueReport = assessLoadout(balanced, atValue);
  assert.equal(valueReport.value, 4000);
  assert.equal(valueReport.ready, true);
  assert.ok(valueReport.weight < 800);
  const costly = setLoadoutAmount(balanced, atValue, 'resources', 'wood', 1);
  assert.equal(assessLoadout(balanced, costly).value, 4001);
  assert.equal(assessLoadout(balanced, costly).ready, false);
  assert.ok(assessLoadout(balanced, costly).reasons.some(reason => reason.includes('价值')));
  assert.deepEqual(validateLoadout(balanced, costly), costly);
  const allOwned = selected(balanced, balanced.army, balanced.resources);
  const overBoth = assessLoadout(balanced, allOwned);
  assert.ok(overBoth.weight > overBoth.weightLimit && overBoth.value > overBoth.valueLimit);
  assert.equal(overBoth.ready, false);
});

test('M1 technology and military policy factors are charged in value and retained in base power', () => {
  const buildings = { militia: 'barracks', archer: 'archery', cavalry: 'stable', siege: 'workshop' };
  for (const route of ['siege', 'balanced', 'cavalry']) {
    const a = archive(route);
    const army = Object.fromEntries(UNITS.map(unit => [unit.id, Math.min(2, a.army[unit.id])]));
    const l = selected(a, army, { food: 50, wood: 3, stone: 4, iron: 5, gold: 6 });
    const report = assessLoadout(a, l);
    const policies = Object.values(a.policies).filter(policy => policy === 'military').length;
    let numerator = 0;
    let untrained = 0;
    let trained = 0;
    for (const unit of UNITS) {
      const base = army[unit.id] * EXPEDITION_RULES.unitValues[unit.id];
      untrained += base;
      trained += base * (100 + 6 * a.buildings[buildings[unit.id]]);
      numerator += base * (100 + 6 * a.buildings[buildings[unit.id]]) * (100 + 4 * policies);
    }
    const resourcesValue = 50 + 3 + 4 + 15 + 12;
    assert.equal(report.value, Math.ceil(numerator / 10000) + resourcesValue);
    assert.ok(report.value > untrained + resourcesValue);
    if (policies > 0) assert.ok(report.value > Math.ceil(trained / 100) + resourcesValue);
    assert.equal(report.power, power({ ...a.finalState, army }));
    assert.equal(report.weightLimit, 800);
    assert.equal(report.valueLimit, 4000);
  }
  // Round only the military total, not each unit. Exact integer percentage
  // arithmetic also keeps integral totals from accidentally rounding up twice.
  const a = archive('balanced');
  const l = selected(a, { archer: 125 }, { food: 63 });
  assert.equal(assessLoadout(a, l).value, Math.ceil(125 * 13 * 136 * 124 / 10000) + 63);
  const mounted = archive('cavalry');
  assert.equal(assessLoadout(mounted, selected(mounted, { cavalry: 125 }, { food: 63 })).value, 4524 + 63);
});

test('different routes retain distinct stock; repeated ready/edit/reuse copies never drain archives', () => {
  const siege = archive();
  const balanced = archive('balanced');
  const cavalry = archive('cavalry');
  for (const [a, b] of [[siege, balanced], [siege, cavalry], [balanced, cavalry]]) {
    assert.equal(a.seed, b.seed);
    assert.notDeepEqual(a.army, b.army);
    assert.notDeepEqual(a.resources, b.resources);
  }
  const before = JSON.stringify(siege);
  let current = emptyLoadout(siege);
  const initial = current;
  for (let index = 0; index < 12; index++) {
    const previous = current;
    const snapshot = clone(previous);
    current = setLoadoutAmount(siege, current, 'army', 'siege', 5);
    assert.notEqual(current, previous);
    assert.deepEqual(previous, snapshot);
    current = setLoadoutAmount(siege, current, 'resources', 'food', 50);
    assert.equal(assessLoadout(siege, current).ready, true);
    const second = selected(siege, { siege: 5 }, { food: 50 });
    assert.deepEqual(current, second);
    assertDeepFrozen(current);
    current = emptyLoadout(siege);
  }
  assert.deepEqual(current, initial);
  assert.equal(JSON.stringify(siege), before);
});

test('archives stay pure and local-only with no clocks, platform APIs or battle launching', async () => {
  const source = await readFile(new URL('../assets/Archives.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\bDate\b|Math\.random|setTimeout|setInterval|globalThis|localStorage|\bcc\b|\bfetch\s*\(|\brequire\s*\(/);
  const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1]);
  assert.deepEqual(imports, ['./Rules.ts', './Rules.ts']);
  assert.match(source, /NOT authentication/);
});

test('archive controls meet 44 CSS pixels at 360×640 without covering each other or guidance', async () => {
  const scale = 640 / 1688; // SHOW_ALL scale of the smallest supported viewport
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const playing = { phase: 'playing', side: 'a', players: [{ side: 'a', ready: true }, { side: 'b', ready: true }] };
  const cases = [
    { name: 'local summary', online: false, room: null, view: 'summary', page: 'army' },
    { name: 'local troops', online: false, room: null, view: 'loadout', page: 'army' },
    { name: 'local supplies', online: false, room: null, view: 'loadout', page: 'resources' },
    { name: 'online troops while unready', online: true, room: { phase: 'waiting', side: 'a', players: [{ side: 'a', ready: false }] }, view: 'loadout', page: 'army' },
    { name: 'online supplies while ready', online: true, room: { phase: 'waiting', side: 'a', players: [{ side: 'a', ready: true }] }, view: 'loadout', page: 'resources' },
    { name: 'online summary during a match', online: true, room: playing, view: 'summary', page: 'army' },
    { name: 'online troops during a match', online: true, room: playing, view: 'loadout', page: 'army' },
    { name: 'no archive yet', online: true, room: null, view: 'summary', page: 'army', without: true },
  ];
  for (const scenario of cases) {
    const panel = await archiveEditor(scenario.room, scenario.online, !scenario.without);
    Object.assign(panel.ctx, { archiveView: scenario.view, draftPage: scenario.page });
    panel.buttons.clear(); panel.textBoxes.length = 0; panel.labels.length = 0;
    panel.ctx.archives();
    assert.ok(panel.buttons.size >= (scenario.without ? 1 : 4), `${scenario.name}: controls drawn`);
    for (const [id, button] of panel.buttons) {
      const size = Math.round(Math.min(button.w, button.h) * scale * 100) / 100;
      assert.ok(size >= 44, `${scenario.name}: ${id} is ${size} CSS pixels`);
      assert.ok(button.x >= 0 && button.x + button.w <= 780 && button.y >= 0 && button.y + button.h <= 1440, `${scenario.name}: ${id} stays above the footer`);
      for (const [otherId, other] of panel.buttons) {
        if (otherId !== id) assert.equal(overlaps(button, other), false, `${scenario.name}: ${id} overlaps ${otherId}`);
      }
    }
    if (scenario.view !== 'loadout') {
      assert.equal([...panel.buttons.keys()].some(id => id.startsWith('loadout:') || id === 'save-loadout'), false, `${scenario.name}: no editor controls`);
      continue;
    }
    const lock = networkStatus.loadoutLockReason(scenario.room);
    const guidance = panel.textBoxes.find(box => box.value === (lock || '✓ 配置符合本地预算，可保存；不代表已进入对战。'));
    assert.ok(guidance, `${scenario.name}: budget or lock guidance drawn`);
    for (const [id, button] of panel.buttons) assert.equal(overlaps(guidance, button), false, `${scenario.name}: ${id} covers guidance`);
    const rows = scenario.page === 'army' ? UNITS.map(unit => unit.id) : [...RESOURCE_KEYS];
    const names = { ...Object.fromEntries(UNITS.map(unit => [unit.id, unit.name])), food: '粮食', wood: '木材', stone: '石料', iron: '铁锭', gold: '银两' };
    for (const id of rows) {
      assert.ok(panel.labels.includes(names[id]), `${scenario.name}: ${id} is named`);
      assert.ok(panel.labels.includes(scenario.page === 'army' ? '5' : id === 'food' ? '100' : '0'), `${scenario.name}: ${id} amount is visible`);
      for (const sign of ['minus', 'plus']) {
        const control = panel.buttons.get(`loadout:${id}:${sign}`);
        assert.ok(control, `${scenario.name}: loadout:${id}:${sign}`);
        assert.ok(control.w * scale >= 44 && control.h * scale >= 44, `${scenario.name}: loadout:${id}:${sign} is large in both directions`);
      }
    }
    assert.equal(panel.labels.filter(label => label.startsWith('拥有 ')).length, rows.length, `${scenario.name}: ownership shown for every row`);
  }
  const back = async room => (await archiveEditor(room, true)).buttons.get('loadout-to-room').label;
  assert.match(await back({ phase: 'waiting', side: 'a', players: [{ side: 'a', ready: true }] }), /取消准备/);
  assert.match(await back(playing), /返回战场/);
  assert.match(await back(null), /逐鹿/);
});

test('archive feedback also spares the summary view actions', async () => {
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('  private render() {'), source.indexOf('  private header() {'))
    .replace('private render()', 'function render()');
  class TestNode { constructor() { this.layer = 0; } }
  const render = new Function('Node', 'W', 'H', 'C', 'ORDER_PANEL_HEIGHT', 'ORDER_FEEDBACK_Y',
    `${stripTypeScriptTypes(section)};return render;`)(TestNode, 780, 1688, { bg: '', deep: '', paper: '', ink: '' }, 1400, 948);
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const [kind, message] of [['toast', STORAGE.met.notice.find(message => message.includes('不能开始无法封存'))], ['netError', '上一条指令结果未知，请重试原指令确认。'], ['saveError', STORAGE.failedWrite]]) {
    const panel = await archiveEditor(null, true);
    Object.assign(panel.ctx, { ready: true, tab: 'archives', archiveView: 'summary', modal: '', paused: false, busy: null, netBusy: false,
      node: { layer: 0, addChild: () => {} }, header: () => {}, footer: () => {},
      makeLayer: name => { panel.ctx.currentLayer = name; } });
    panel.ctx[kind] = message;
    panel.buttons.clear(); panel.labels.length = 0; panel.rectangles.length = 0; panel.textBoxes.length = 0;
    render.call(panel.ctx);
    assert.ok(panel.labels.some(value => unbroken(value) === message), `${kind} must remain visible`);
    // With a network reminder the second action of the summary view is the retry.
    assert.ok(panel.buttons.has('archive-start-loadout') && panel.buttons.has(kind === 'netError' ? 'network-retry' : 'archive-new-campaign'), `${kind}: summary actions drawn`);
    assert.equal(panel.buttons.has('save-loadout'), false, `${kind}: no editor action on the summary view`);
    const text = panel.textBoxes.find(b => unbroken(b.value) === message);
    const surfaces = panel.rectangles.filter(r => r.x <= text.x && r.y <= text.y && r.x + r.w >= text.x + text.w && r.y + r.h >= text.y + text.h);
    assert.ok(surfaces.length, `${kind} has a feedback surface`);
    const feedback = surfaces.sort((a, b) => a.w * a.h - b.w * b.h)[0];
    assert.ok(feedback.y >= 1212 && feedback.y + feedback.h <= 1292, `${kind}: feedback stays in its own band`);
    for (const [id, button] of panel.buttons) {
      assert.equal(overlaps(feedback, button), false, `${kind} covers ${id}`);
    }
  }
});
