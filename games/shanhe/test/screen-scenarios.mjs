import { snapshots, sealed, readyLoadout, matchFixture, crowdedFixture, finishedFixture, lostBattle, screen, online, clone } from './screen-harness.mjs';
import { readFileSync } from 'node:fs';
import { BATTLE_NODES } from '../assets/Battle.ts';
import * as rules from '../assets/Rules.ts';
import { storageMessages } from './storage-messages.mjs';

// The ordinary game states in which screens are inspected, shared by the layout tests and
// the text report. Every call draws fresh views: a view only changes when it is redrawn.
// Page entries are [name, view, controls that must exist, …]; dialog entries are
// [name, view, controls that must exist].
const STORAGE = storageMessages();
export const feedbackMessages = {
  toast: '第5日 · 粮食 +24。',
  // What a refused write says, as the storage writes it: the fixture was a sentence of this file's own.
  saveError: STORAGE.failedWrite,
  netError: '上一条指令结果未知，请重试原指令确认。',
};

export const campaignStates = (() => {
  const poor = clone(snapshots.firstRegion); for (const key of rules.RESOURCE_KEYS) poor.resources[key] = 0;
  const building = clone(snapshots.firstRegion); building.construction = { id: 'lumber', remaining: 2 };
  const stocked = clone(building); for (const key of rules.RESOURCE_KEYS) stocked.resources[key] = 1000000;
  // Every source collected and the stock spent: a cost is short even with the reserves, the
  // longest message the rules produce. The hall is two levels short for the stables.
  const drained = clone(snapshots.firstRegion);
  for (const key of rules.RESOURCE_KEYS) { drained.resources[key] = 0; for (const source of Object.values(drained.ledger.sources)) source.remaining[key] = 0; }
  drained.buildings.hall = 2;
  // Work in progress and four resources short: the note keeps its lines for the shortage alone.
  const buildingShort = clone(snapshots.firstRegion); buildingShort.construction = { id: 'lumber', remaining: 2 };
  for (const key of rules.RESOURCE_KEYS) buildingShort.resources[key] = 0;
  return { poor, building, stocked, drained, buildingShort, maxed: clone(snapshots.won) };
})();

// Five militia against a bandit camp: a defeat the rules still allow, for the page that warns of it.
export const outnumbered = () => { const state = clone(snapshots.firstRegion); state.army = { militia: 5, archer: 0, cavalry: 0, siege: 0 }; return state; };
export function campaignPages() {
  const { poor, building, stocked, drained, maxed } = campaignStates;
  return [
    // name, state, screen setup, controls that must exist, fewest explanatory lines drawn
    ['home first day', snapshots.start, { selected: 'farm' }, ['help', 'build', 'next-day', 'pause', 'auto', 'ledger'], 4],
    ['home new building', snapshots.start, { selected: 'barracks' }, ['help', 'build'], 3],
    ['home without resources', poor, { selected: 'hall' }, ['help', 'build'], 4],
    ['home under construction', building, { selected: 'lumber' }, ['help', 'build'], 4],
    ['home under construction with stock', stocked, { selected: 'lumber' }, ['help', 'build'], 4],
    ['home when the reserves are spent', drained, { selected: 'workshop' }, ['help', 'build'], 4],
    ['home blocked by the hall and the reserves', drained, { selected: 'stable' }, ['help', 'build'], 4],
    ['home when unified', maxed, { selected: 'market' }, ['help', 'build'], 4],
    ['world first target', snapshots.start, { tab: 'world', region: 0, siteId: 'r1-bandit' }, ['attack', 'tactic:steady', 'tactic:assault', 'tactic:ambush', 'region:0', 'region:5', 'site:r1-bandit'], 2],
    ['world after first region', snapshots.firstRegion, { tab: 'world', region: 1, siteId: 'r2-bandit' }, ['attack', 'tactic:steady', 'region:1'], 2],
    ['world own site', snapshots.firstRegion, { tab: 'world', region: 0, siteId: 'r1-city' }, ['pacify'], 3],
    // The maps no scenario drew to 046: the third, the fourth and the fifth region, with their descriptions.
    ['world third region', snapshots.beforeFinal, { tab: 'world', region: 2, siteId: 'r3-city' }, ['pacify', 'region:2', 'region:3'], 3],
    ['world fourth region', snapshots.fourthRegion, { tab: 'world', region: 3, siteId: 'r4-bandit' }, ['pacify', 'region:3', 'region:4'], 3],
    ['world fifth region', snapshots.beforeFinal, { tab: 'world', region: 4, siteId: 'r5-city' }, ['pacify', 'region:4', 'region:5'], 3],
    ['world before the capital', snapshots.beforeFinal, { tab: 'world', region: 5, siteId: 'r6-capital' }, ['attack'], 2],
    ['world distant capital', snapshots.start, { tab: 'world', region: 5, siteId: 'r6-capital' }, ['attack'], 2],
    ['world outmatched', outnumbered(), { tab: 'world', region: 1, siteId: 'r2-bandit' }, ['attack'], 2],
    ['world when unified', maxed, { tab: 'world', region: 5, siteId: 'r6-capital' }, ['pacify'], 3],
    ['army first day', snapshots.start, { tab: 'army' }, ['recruit:militia', 'recruit:archer', 'recruit:cavalry', 'recruit:siege'], 6],
    ['army mid campaign', snapshots.firstRegion, { tab: 'army' }, ['recruit:militia', 'recruit:archer', 'recruit:cavalry', 'recruit:siege'], 6],
    ['chronicle first day', snapshots.start, { tab: 'chronicle' }, ['chronicle:regions', 'chronicle:logs', 'policy:0', 'policy:5', 'rewind', 'instructions', 'reset'], 2],
    ['chronicle with a policy', snapshots.firstRegion, { tab: 'chronicle' }, ['policy:0', 'rewind', 'instructions', 'reset'], 2],
    ['chronicle records', snapshots.firstRegion, { tab: 'chronicle', chroniclePage: 'logs' }, ['chronicle:regions', 'chronicle:logs', 'rewind'], 2],
    // From 052: the record late in a campaign, with more entries than the page has rows (the rows nearest the buttons).
    ['chronicle records late in the campaign', snapshots.beforeFinal, { tab: 'chronicle', chroniclePage: 'logs' }, ['chronicle:regions', 'chronicle:logs', 'rewind', 'instructions', 'reset'], 2],
    ['footer local', snapshots.start, {}, ['next-day', 'pause', 'auto', 'ledger', 'tab:home', 'tab:world', 'tab:army', 'tab:chronicle', 'tab:archives', 'tab:network'], 0],
    ['footer online outside a room', snapshots.firstRegion, { online: true, serverView: { room: null } }, ['next-day', 'pause', 'auto', 'ledger', 'tab:network'], 0],
    ['footer online waiting room', snapshots.firstRegion, { online: true, serverView: { room: { phase: 'waiting' } } }, ['go-battle', 'pause'], 0],
    ['footer online during a match', snapshots.firstRegion, { online: true, serverView: { room: { phase: 'playing', battle: { status: 'playing' } } } }, ['go-battle', 'pause'], 0],
  ];
}

export function campaignDialogs() {
  const room = { phase: 'playing', side: 'a', battle: { status: 'playing' } };
  return [
    ['pause local', snapshots.firstRegion, { paused: true }, ['resume']],
    ['pause during a match', snapshots.firstRegion, { paused: true, online: true, serverView: { room } }, ['resume']],
    ['march in progress', snapshots.firstRegion, { tab: 'world', busy: { siteId: 'r2-bandit', tactic: 'steady', elapsed: 0.5 } }, ['pause']],
    ['restart', snapshots.firstRegion, { modal: 'reset' }, ['cancel', 'confirm-reset']],
    ['restart with unreadable save', snapshots.firstRegion, { modal: 'reset', unreadable: true }, ['cancel', 'confirm-reset']],
    ['checkpoint', snapshots.firstRegion, { modal: 'rewind' }, ['cancel-rewind', 'confirm-rewind']],
    ['instructions', snapshots.firstRegion, { modal: 'help' }, ['close']],
    ['defeat report', lostBattle(), { modal: 'result' }, ['close-result']],
    // Reports of won battles: the last fort of the first region, and the first capture of the fourth.
    ['won report', snapshots.firstRegion, { modal: 'result' }, ['close-result']],
    ['report of the fourth region', snapshots.fourthRegion, { modal: 'result' }, ['close-result']],
    ['victory report', snapshots.won, { modal: 'victory' }, ['close-result']],
    // The same report in the server's mode, and with a final state that could not be saved: two sentences no scenario drew.
    ['victory report online', snapshots.won, { modal: 'victory', online: true, serverView: { room: null } }, ['close-result']],
    ['victory report, the final state not saved', snapshots.won, { modal: 'victory', saveError: feedbackMessages.saveError }, ['close-result']],
    ['ledger home', snapshots.firstRegion, { modal: 'ledger', ledgerRegion: -1 }, ['ledger:home', 'ledger:region:0', 'ledger:region:5', 'close-ledger']],
    ['ledger last region', snapshots.beforeFinal, { modal: 'ledger', ledgerRegion: 5 }, ['ledger:region:5', 'close-ledger']],
    ['policy open', snapshots.start, { modal: 'policy', region: 0 }, ['policy:civil', 'policy:military', 'confirm-policy', 'cancel-policy']],
    ['policy decided', snapshots.firstRegion, { modal: 'policy', region: 0 }, ['policy:civil', 'policy:military', 'confirm-policy', 'cancel-policy']],
    ['policy military', snapshots.start, { modal: 'policy', policyChoice: 'military' }, ['policy:civil', 'policy:military', 'confirm-policy', 'cancel-policy']],
  ];
}
// The same dialogs, drawn: [name, view, controls].
export const campaignDialogViews = () => campaignDialogs().map(([name, state, setup, expected]) => [name, screen(state, setup), expected]);

// A sealed archive with a saved loadout in the local profile, as the archive pages need it.
export const archived = () => ({ tab: 'archives', profileDurable: true, profile: { archives: [sealed], loadouts: { [sealed.id]: readyLoadout }, selectedArchiveId: sealed.id } });

export function onlineScreens() {
  const room = matchFixture(), finished = finishedFixture(), crowded = crowdedFixture;
  const waiting = { code: 'QINGHE', side: 'a', phase: 'waiting', players: [{ side: 'a', ready: false, connected: true }, { side: 'b', ready: false, connected: true }], battle: null };
  const prepared = { ...waiting, players: [{ side: 'a', ready: true, connected: true }, { side: 'b', ready: true, connected: true }] };
  const members = waiting.players;
  const over = outcome => ({ code: 'QINGHE', side: 'a', phase: 'ended', players: members, battle: null, ...outcome });
  const match = patch => ({ ...room('a'), ...patch });
  const nodes = BATTLE_NODES.map(node => `battle-node:${node.id}`);
  const field = { tab: 'network', room: room('a'), selectedSquad: 'a1', battleNode: 'center' };
  return {
    room, match, finished, crowded, field,
    // name, view, controls that must exist, server mode (network reminder possible), page shows the band with its retry
    pages: [
      ['network before connecting', screen(snapshots.won, { tab: 'network' }), ['battle-help', 'connect-online', 'next-day', 'pause', 'auto', 'ledger'], false],
      ['network lobby', online(snapshots.won, { tab: 'network', room: null }), ['battle-help', 'room-create', 'room-join', 'room-configure', 'next-day', 'pause', 'auto', 'ledger'], true, true],
      ['network waiting room', online(snapshots.won, { tab: 'network', room: waiting }), ['battle-help', 'room-ready', 'room-leave', 'go-battle', 'pause'], true, true],
      ['network match', online(snapshots.won, field), ['battle-help', 'squad:a1', 'squad:a2', 'battle-move', 'battle-orders', ...nodes, 'go-battle', 'pause'], true, true],
      ['network crowded place', online(snapshots.won, { ...field, room: crowded('centre')('a') }), ['battle-help', 'squad:a1', 'squad:a2', 'squad:a3', 'battle-move', 'battle-orders', ...nodes, 'go-battle', 'pause'], true, true],
      ['network enemy alone in sight', online(snapshots.won, { ...field, room: crowded('apart')('a') }), ['battle-help', 'squad:a1', 'squad:a2', 'squad:a3', ...nodes, 'go-battle', 'pause'], true, true],
      ['network ended match', online(snapshots.won, { tab: 'network', room: match({ phase: 'ended', battle: finished }) }), ['battle-help', 'room-leave'], true, true],
      ['network ended match lost', online(snapshots.won, { tab: 'network', room: match({ side: 'b', phase: 'ended', battle: finishedFixture('b') }) }), ['battle-help', 'room-leave'], true, true],
      ['network stored result', online(snapshots.won, { tab: 'network', room: over({ result: { winner: 'a', reason: 'home' } }) }), ['room-leave'], true, true],
      ['network stored result lost', online(snapshots.won, { tab: 'network', room: over({ side: 'b', result: { winner: 'a', reason: 'home' } }) }), ['room-leave'], true, true],
      // From 057: a match the server lost in a restart has the reason of its own; a room that ended before a match began has neither a battle nor a result.
      ['network interrupted match', online(snapshots.won, { tab: 'network', room: over({ reason: 'server restart' }) }), ['room-leave'], true, true],
      ['network room ended before a match', online(snapshots.won, { tab: 'network', room: over({ reason: 'both-disconnected' }) }), ['room-leave'], true, true],
      ['archive empty', screen(snapshots.firstRegion, { tab: 'archives' }), ['archive-return'], false],
      ['archive empty online', online(snapshots.firstRegion, { tab: 'archives', archives: [] }), ['archive-return'], true, true],
      ['archive summary', screen(snapshots.won, archived()), ['archive-prev', 'archive-summary', 'archive-loadout', 'archive-next', 'archive-start-loadout', 'archive-new-campaign'], false],
      ['archive summary online', online(snapshots.won, { tab: 'archives' }), ['archive-prev', 'archive-summary', 'archive-loadout', 'archive-next', 'archive-start-loadout'], true],
      ['archive editor offline', screen(snapshots.won, { ...archived(), archiveView: 'loadout' }), ['archive-prev', 'loadout:army', 'loadout:resources', 'loadout:militia:minus', 'loadout:militia:plus', 'save-loadout'], false],
      ['archive editor supplies', online(snapshots.won, { tab: 'archives', archiveView: 'loadout', draftPage: 'resources' }), ['loadout:army', 'loadout:resources', 'loadout:food:minus', 'loadout:food:plus', 'loadout:gold:minus', 'save-loadout', 'loadout-to-room'], true],
      ['archive editor in a prepared room', online(snapshots.won, { tab: 'archives', archiveView: 'loadout', room: prepared }), ['save-loadout', 'loadout-to-room'], true],
    ],
    dialogs: [
      ['network orders panel', online(snapshots.won, { ...field, modal: 'battle-orders' }), ['battle-merge', 'battle-unit', 'battle-recruit-count', 'battle-split', 'battle-recruit', 'battle-surrender', 'close-battle-orders']],
      ['network orders panel after the match', online(snapshots.won, { tab: 'network', room: match({ phase: 'ended', battle: finished }), modal: 'battle-orders' }), ['close-battle-orders']],
      ['network surrender', online(snapshots.won, { tab: 'network', room: room('a'), modal: 'surrender' }), ['cancel-surrender', 'confirm-surrender']],
      ['network battle help before connecting', screen(snapshots.won, { tab: 'network', modal: 'battle-help' }), ['battle-help-prev', 'battle-help-next', 'close-battle-help']],
      ...[0, 1, 2].map(page => ['network battle help ' + (page + 1), online(snapshots.won, { tab: 'network', room: room('a'), modal: 'battle-help', battleHelpPage: page }), ['battle-help-prev', 'battle-help-next', 'close-battle-help']]),
    ],
  };
}

// Every screen the text report and the text tests inspect: campaign pages and dialogs,
// online pages and dialogs, the feedback texts in their real places and the longest
// notices. Entries are [name, view, a dialog covers the page].
export function* textScreens() {
  for (const [name, state, setup] of campaignPages()) yield [name, screen(state, setup), false];
  for (const [name, view] of campaignDialogViews()) yield [name, view, true];
  const { pages, dialogs, room, match, finished, field } = onlineScreens();
  for (const [name, view] of pages) yield [name, view, false];
  for (const [name, view] of dialogs) yield [name, view, true];
  // The other side away: the room row, the line under the map and the line of the orders panel.
  const away = [{ side: 'a', ready: true, connected: true }, { side: 'b', ready: true, connected: false }];
  yield ['network waiting room, other side away', online(snapshots.won, { tab: 'network', room: { code: 'QINGHE', side: 'a', phase: 'waiting', players: away, battle: null } }), false];
  yield ['network match, other side away', online(snapshots.won, { tab: 'network', room: { ...room('a'), players: away }, selectedSquad: 'a1', battleNode: 'center' }), false];
  yield ['network orders panel, other side away', online(snapshots.won, { tab: 'network', room: { ...room('a'), players: away }, selectedSquad: 'a1', battleNode: 'center', modal: 'battle-orders' }), true];
  for (const [label, setup, kinds] of [['home', { tab: 'home' }, ['toast', 'saveError']], ['army', { tab: 'army' }, ['toast']], ['home', 'online', ['netError']],
    ['network lobby', 'online-network', ['netError']], ['archive summary', { tab: 'archives', ...archived() }, ['toast']],
    ['archive editor', { tab: 'archives', archiveView: 'loadout', ...archived() }, ['toast']]]) {
    for (const kind of kinds) {
      const view = setup === 'online' ? online(snapshots.firstRegion, { tab: 'home' })
        : setup === 'online-network' ? online(snapshots.firstRegion, { tab: 'network' }) : screen(snapshots.firstRegion, setup);
      view.ctx[kind] = feedbackMessages[kind]; view.draw();
      yield [`${label} ${kind}`, view, false];
    }
  }
  // Every message of the storage a player can meet, in the boxes the page gives them: the band of a failed save on a
  // page and on an archive page, and the notice.
  for (const [list, label] of [[STORAGE.met.atOpening, 'at the opening'], [STORAGE.met.ofASave, 'of a save']])
    for (const [index, message] of list.entries()) {
      yield [`save warning ${label} ${index + 1}`, screen(snapshots.firstRegion, { tab: 'home', saveError: message }), false];
      // A load that ended unreadable leaves no archive to select: the band of an archive page is for what a save fails with.
      if (list === STORAGE.met.ofASave) yield [`archive save warning ${index + 1}`, screen(snapshots.won, { tab: 'archives', archiveView: 'loadout', ...archived(), saveError: message }), false];
    }
  for (const [index, message] of STORAGE.met.notice.entries()) yield [`storage notice ${index + 1}`, screen(snapshots.firstRegion, { tab: 'home', toast: message }), false];
  // One the rules write, and every sentence the page writes in a notice of its own, read from its source: no
  // copy of such a sentence is kept here that could differ from the page's.
  const pageSource = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const literals = argument => [...argument.matchAll(/'([^']*)'/g)].map(([, text]) => text);
  const own = [...pageSource.matchAll(/this\.notice\(([^;]*?)\);/g)].flatMap(([, argument]) => literals(argument));
  const notices = ['资源不足，无法开工。', ...own];
  for (const message of notices) {
    const view = screen(snapshots.firstRegion, { online: true, tab: 'world' });
    view.ctx.toast = message; view.draw();
    yield ['world long notice', view, false];
  }
  // Every sentence the network reminder can show: the page's own (what it gives netError) and the network
  // client's (what it throws), read from their sources, each in the band as the page draws it. From 056 the sentence of a command whose result
  // is not known is one — the client's, in a name of its own, which the page shows from its poll —: read where the client keeps it.
  const clientSource = readFileSync(new URL('../assets/NetworkClient.ts', import.meta.url), 'utf8');
  const reminders = [...new Set([
    ...[...pageSource.matchAll(/this\.netError = ([^;]*?);/g)].flatMap(([, assignment]) => literals(assignment)),
    ...[...clientSource.matchAll(/new Error\(([^;]*?)\);/g)].flatMap(([, argument]) => literals(argument)),
    ...[...clientSource.matchAll(/^export const \w+ = '([^']*)';$/gm)].map(([, text]) => text),
  ].filter(text => /[一-鿿]/.test(text)))];
  for (const [index, message] of reminders.entries()) {
    yield [`network reminder ${index + 1}`, online(snapshots.firstRegion, { tab: 'network', netError: message }), false];
    // From 054: the same sentences where the page draws them in its other two boxes — the panel of orders (470 wide from 054: 406 before) and the archive
    // views (708 wide) —, each in the box the page gives them there.
    yield [`network reminder in the orders panel ${index + 1}`, online(snapshots.won, { ...field, modal: 'battle-orders', netError: message }), true];
    yield [`network reminder on the archive editor ${index + 1}`, online(snapshots.won, { tab: 'archives', archiveView: 'loadout', netError: message }), false];
    // From 056: and where the page stands before it is connected — under the button of the server campaign, in the box the page gives them
    // there —, as the page breaks them there. Where the client has given no reason the page writes its own sentence there: that is the
    // screen “network before connecting” among the pages of the network.
    yield [`network connect reason ${index + 1}`, screen(snapshots.won, { tab: 'network', netError: message }), false];
  }
  // From 054: the reminder on a battlefield, where the orders move up for its band; on a finished match, where the card is drawn
  // shorter; on the summary of the archives, where the retry takes the second action's place; and a notice during a match.
  yield ['network match with the reminder', online(snapshots.won, { ...field, netError: feedbackMessages.netError }), false];
  yield ['network ended match with the reminder', online(snapshots.won, { tab: 'network', room: match({ phase: 'ended', battle: finished }), netError: feedbackMessages.netError }), false];
  yield ['archive summary with the reminder', online(snapshots.won, { tab: 'archives', netError: feedbackMessages.netError }), false];
  yield ['network match with a notice', online(snapshots.won, { ...field, toast: 'A1拆分出A3。' }), false];
  const locked = screen(snapshots.firstRegion, { tab: 'world', region: 1, siteId: 'r2-bandit' });
  yield ['world attack reason', locked, false];
  // The notice that covers everything when the window is too small for the sheet.
  yield ['window notice', screen(snapshots.firstRegion, { windowSmall: true }), false];
}
