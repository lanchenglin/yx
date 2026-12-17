import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as rules from '../assets/Rules.ts';
import { BATTLE_NODES } from '../assets/Battle.ts';
import { foeAwayNotice } from '../assets/BattleStatus.ts';
import { SHEET, SHORTEST_SHEET, sheetScale, sheetTooSmall } from '../assets/SheetFit.ts';
import {
  SCALE, FEEDBACK_TOP, ARCHIVE_FEEDBACK_TOP, FOOTER_TOP, WIDTH, HEIGHT, overlaps, inside, overlapSize, clone,
  snapshots, screen, online, cssSize, matchFixture, lineHeightOf, lineHeightAssignments, RESOURCE_NAMES,
} from './screen-harness.mjs';
import { campaignPages, campaignDialogViews, campaignStates, onlineScreens, textScreens, archived, feedbackMessages as MESSAGES } from './screen-scenarios.mjs';
import { storageMessages } from './storage-messages.mjs';
import { campaignMessages, completeCampaign } from './campaign-helper.mjs';
import { renderedSize, drawnSize, textReport, lineWidth, wrappedLines, FONTS, scaled } from './text-fit.mjs';

// Every screen — campaign pages, footer, dialogs, the archive editor and the online
// screens — is drawn with fixed 780x1688 coordinates. These tests run the real drawing
// code in ordinary game states (see screen-scenarios.mjs) and read back the controls it
// registers, so a small or overlapping target fails here before a 25 minute browser run.
// They never replace what the browser checks with real input.

const ids = view => [...view.controls.keys()].sort();
// Explanatory text of each page body: what a control must never paint over.
const GUIDANCE = {
  home: text => text.x === 48 && text.y > 850,
  world: text => text.x === 46 && text.y > 940,
  army: text => (text.x === 44 || text.x === 116) && text.y > 560, // left column: name, description and cost of two cards
  chronicle: text => text.x === 46 && text.y < 500,
};

function assertTargets(name, view, expected) {
  for (const id of expected) assert.ok(view.controls.has(id), `${name}: ${id} is drawn`);
  // The page subtitle sits beside a header button (玩法, 战场规则), never under it; a
  // dialog legitimately covers the page it belongs to.
  const subtitle = view.ctx.modal || view.ctx.paused ? undefined : view.texts.find(box => box.layer === 'Page' && box.x === 30 && box.y === 358);
  if (subtitle) for (const [id, control] of view.controls) assert.equal(overlaps(subtitle, control), false, `${name}: ${id} covers the page subtitle`);
  for (const [id, control] of view.controls) {
    assert.ok(cssSize(control) >= 44, `${name}: ${id} is ${cssSize(control)} CSS pixels (${control.w}x${control.h})`);
    assert.ok(control.x >= 0 && control.x + control.w <= WIDTH && control.y >= 0 && control.y + control.h <= HEIGHT, `${name}: ${id} is on screen`);
    for (const [otherId, other] of view.controls) {
      if (otherId === id) continue;
      if (overlaps(control, other)) {
        // Two map places may share a small corner; the later place owns it, as before.
        const shared = overlapSize(control, other);
        assert.ok(id.startsWith('site:') && otherId.startsWith('site:') && shared.w <= 60 && shared.h <= 16,
          `${name}: ${id} overlaps ${otherId} by ${shared.w}x${shared.h}`);
      }
    }
  }
}
function assertAboveFeedback(name, view) {
  for (const [id, control] of view.controls) {
    if (control.y < 1400) assert.ok(control.y + control.h <= FEEDBACK_TOP, `${name}: ${id} reaches the feedback band (${control.y}+${control.h})`);
  }
  assert.ok(view.controls.has('tab:home') && view.controls.has('tab:network'), `${name}: tab strip drawn`);
}
function assertClearOfGuidance(name, view, minimum) {
  const guidance = view.texts.filter(text => text.layer === 'Page' && GUIDANCE[view.ctx.tab](text));
  assert.ok(guidance.length >= minimum, `${name}: ${guidance.length} guidance lines drawn`);
  for (const text of guidance) {
    for (const [id, control] of view.controls) {
      assert.equal(overlaps(text, control), false, `${name}: ${id} covers the text "${text.value.slice(0, 24)}"`);
    }
  }
}
function feedbackSurfaces(view, message) {
  const text = view.texts.find(box => box.value === message);
  assert.ok(text, `feedback "${message.slice(0, 18)}" is drawn`);
  const painted = view.rectangles.filter(r => r.layer === text.layer && r.x <= text.x && r.y <= text.y && r.x + r.w >= text.x + text.w && r.y + r.h >= text.y + text.h);
  assert.ok(painted.length, 'feedback has a painted surface');
  return painted.sort((a, b) => a.w * a.h - b.w * b.h)[0];
}
// One kind of feedback on a page: it stays above the footer and never covers a control,
// except the retry that belongs inside the network band.
function assertFeedback(name, view, kind, { band = false } = {}) {
  for (const other of Object.keys(MESSAGES)) if (other !== kind) view.ctx[other] = ''; // one kind at a time
  view.ctx[kind] = MESSAGES[kind]; view.draw();
  const surface = feedbackSurfaces(view, MESSAGES[kind]);
  assert.ok(surface.y >= ARCHIVE_FEEDBACK_TOP && surface.y + surface.h <= FOOTER_TOP, `${name}: ${kind} stays between the page and the footer (${surface.y}+${surface.h})`);
  for (const [id, control] of view.controls) {
    // The retry inside the network band is part of that feedback, not something it covers.
    if (id === 'network-retry' && inside(control, surface)) continue;
    assert.equal(overlaps(surface, control), false, `${name}: ${kind} covers ${id}`);
  }
  if (band) {
    const retry = view.controls.get('network-retry');
    assert.ok(retry, `${name}: the network band carries a retry`);
    assert.ok(cssSize(retry) >= 44, `${name}: the retry is ${cssSize(retry)} CSS pixels (${retry.w}x${retry.h})`);
    assert.ok(inside(retry, surface), `${name}: the retry sits inside the network band`);
  }
}

test('campaign pages give every control 44 CSS pixels at 360x640 without overlap', () => {
  const scenarios = campaignPages();
  for (const [name, state, setup, expected, guidance] of scenarios) {
    const view = screen(state, setup);
    assertTargets(name, view, expected);
    assertAboveFeedback(name, view);
    assertClearOfGuidance(name, view, guidance);
  }
  const places = screen(snapshots.firstRegion, { tab: 'world', region: 3 });
  assert.deepEqual([...places.controls.keys()].filter(id => id.startsWith('site:')).sort(), rules.SITES.filter(site => site.region === 3).map(site => `site:${site.id}`).sort());
  for (const [id, control] of places.controls) if (id.startsWith('site:')) assert.ok(control.w * SCALE >= 44 && control.h * SCALE >= 44, `${id} is large in both directions`);
});

test('campaign feedback never covers a control and keeps its band above the footer', () => {
  const pagesToCheck = [{ tab: 'home' }, { tab: 'world' }, { tab: 'army' }, { tab: 'chronicle', chroniclePage: 'logs' }, { tab: 'chronicle' }, { online: true, tab: 'world' }, { online: true, tab: 'home' }];
  for (const setup of pagesToCheck) {
    // The network reminder belongs to the server mode; the other two appear in both modes.
    for (const kind of Object.keys(MESSAGES)) {
      if (kind === 'netError' && !setup.online) continue;
      const name = `${setup.tab} ${kind}`;
      const view = screen(snapshots.firstRegion, setup);
      assert.ok(view.controls.size >= 8, `${name}: page controls drawn`);
      const before = ids(view);
      assertFeedback(name, view, kind, { band: kind === 'netError' });
      assert.deepEqual(ids(view).filter(id => id !== 'network-retry'), before, `${name}: same controls with feedback`);
    }
  }
  // The day notice waits while the network reminder is shown; both messages stay readable
  // when the save is in trouble at the same time.
  const view = screen(snapshots.firstRegion, { online: true });
  view.ctx.toast = MESSAGES.toast; view.ctx.netError = MESSAGES.netError; view.draw();
  assert.equal(view.texts.some(box => box.layer === 'Notice'), false, 'the day notice is not painted under the network band');
  view.ctx.netError = ''; view.draw();
  assert.equal(view.texts.some(box => box.layer === 'Notice' && box.value === MESSAGES.toast), true, 'the day notice returns once the reminder is gone');
  view.ctx.netError = MESSAGES.netError; view.ctx.saveError = MESSAGES.saveError; view.draw();
  const band = view.rectangles.find(box => box.layer === 'NetworkError');
  const text = view.texts.find(box => box.layer === 'NetworkError' && box.value.includes(MESSAGES.netError));
  assert.ok(band && text, 'the network band is drawn');
  assert.ok(text.value.includes(MESSAGES.saveError), 'the save trouble is repeated inside the network band instead of being hidden under it');
  assert.equal(view.texts.some(box => box.layer === 'SaveWarning'), false, 'no second warning is painted beneath the network band');
  assert.ok(inside(text, band), 'the combined message stays inside the band');
  assert.ok(band.y >= FEEDBACK_TOP && band.y + band.h <= FOOTER_TOP, 'the band stays above the footer');
  for (const [id, control] of view.controls) {
    if (id === 'network-retry') { assert.ok(cssSize(control) >= 44 && inside(control, band)); continue; }
    assert.equal(overlaps(band, control), false, `home double trouble: the band covers ${id}`);
  }
});

test('campaign dialogs give every action 44 CSS pixels inside their panel', () => {
  const scenarios = campaignDialogViews();
  for (const [name, view, expected] of scenarios) {
    assertTargets(name, view, expected);
    const panel = view.rectangles.find(r => r.x === 42 && r.w === 696);
    assert.ok(panel, `${name}: dialog panel drawn`);
    for (const [id, control] of view.controls) {
      assert.ok(control.x >= panel.x && control.x + control.w <= panel.x + panel.w && control.y >= panel.y && control.y + control.h <= panel.y + panel.h, `${name}: ${id} stays inside the panel`);
    }
    assert.equal(view.controls.has('next-day'), false, `${name}: page actions are not reachable behind a dialog`);
  }
});

test('the strength under a map place is one figure a side, however many squads stand there', () => {
  const { crowded } = onlineScreens();
  const strengthLines = view => view.texts.filter(box => box.layer === 'Page' && /^(我|敌)\d+(\/(我|敌)\d+)?$/.test(box.value));
  // What a line is and where it ends up: its text, the place it sits under and the size the
  // engine keeps (a size in the source is only a ceiling).
  const drawn = line => ({ value: line.value, under: line.x + line.w / 2, w: line.w, size: renderedSize(line.value, line.w, line.h, line.size, line.lineHeight) });
  const page = room => online(snapshots.won, { tab: 'network', room });
  // Both sides stack their whole armies on the centre: every squad standing there is added
  // up and our own side comes first, whichever side is looking.
  for (const [side, expected] of [['a', '我400/敌350'], ['b', '我350/敌400']])
    assert.deepEqual(strengthLines(page(crowded('centre')(side))).map(drawn), [{ value: expected, under: 390, w: 132, size: 22 }],
      `${side}: one line under the place, centred, nothing shrunk`);
  // Where it hangs: 94 design pixels below the top of the place's hit region, which starts 28 above its
  // centre — three under the name plate, which ends 63 below the centre. Measured on the build, the ink
  // then sits midway between the plate and the next row of places (it hung 6.5 under the plate and 10
  // above the next row before).
  const centre = page(crowded('centre')('a')), place = centre.controls.get('battle-node:center');
  assert.equal(strengthLines(centre)[0].y - place.y, 94, 'the line hangs 94 design pixels below the top of the place');
  assert.deepEqual([place.w, place.h], [120, 120]);
  // The widest line the rules allow keeps its size in that box; it did not fit the old 120.
  assert.equal(renderedSize('我400/敌400', 132, 30, 22, 30), 22, 'the widest line fits 132');
  assert.ok(renderedSize('我400/敌400', 120, 30, 22, 30) < 22, 'the widest line did not fit the old 120 box');
  // An enemy in sight with none of ours there, and our three squads on another place.
  for (const [side, camp, centre] of [['a', '我400', '敌350'], ['b', '敌400', '我350']]) {
    const lines = strengthLines(page(crowded('apart')(side)));
    assert.deepEqual(lines.map(line => [line.value, drawn(line).under]), [[camp, 247], [centre, 390]], `${side}: a side standing alone is named alone`);
    assert.ok(lines.every(line => drawn(line).size === 22 && line.w === 132), `${side}: both lines keep their size`);
  }
  // Three squads at home, on the outermost columns: the enemy at home is out of sight and
  // the line stays inside the map.
  for (const [side, mine, under] of [['a', '我400', 105], ['b', '我350', 675]]) {
    const [line] = strengthLines(page(crowded('home')(side)));
    assert.equal(line.value, mine, `${side}: only our own squads are named`);
    assert.equal(drawn(line).under, under); assert.equal(drawn(line).size, 22);
    assert.ok(line.x >= 24 && line.x + line.w <= 756, `${side}: the line stays inside the map`);
  }
  // Squads listed one by one, as before, never fitted: the old line is wider than any box a
  // column of the map can give.
  assert.ok(lineWidth('我200/我100/我100/敌350', 22) > 132, 'the old line is wider than 132');
  // An ordinary match reads as it always did: a squad on its own is its own figure.
  assert.deepEqual(strengthLines(page(matchFixture()('a'))).map(line => line.value).sort(), ['我5', '我75']);
});

test('each squad button names the place the squad stands in, or the place it marches to', () => {
  const { crowded } = onlineScreens();
  const page = room => online(snapshots.won, { tab: 'network', room });
  // The text box a button gives its label: the helper leaves 8 pixels left and right, 2 above and below.
  const box = { w: 234 - 16, h: 120 - 4 };
  const buttons = view => [...view.controls].filter(([id]) => id.startsWith('squad:')).map(([, control]) => control.label);
  const keepsItsSize = label => {
    for (const line of label.split('\n')) assert.equal(renderedSize(line, box.w, box.h, 32, lineHeightOf(32, box.h)), 32, `“${line}” is shrunk`);
    assert.equal(renderedSize(label, box.w, box.h, 32, lineHeightOf(32, box.h)), 32, `“${label}” is shrunk as a whole`);
  };
  // An ordinary match: one squad on the road to the centre, one standing at home.
  assert.deepEqual(buttons(page(matchFixture()('a'))), ['A1 · 75兵\n往山河中城', 'A2 · 5兵\n在西本营']);
  // Three squads standing together, each named with the same place.
  assert.deepEqual(buttons(page(crowded('centre')('a'))), ['A1 · 200兵\n在山河中城', 'A2 · 100兵\n在山河中城', 'A3 · 100兵\n在山河中城']);
  assert.deepEqual(buttons(page(crowded('apart')('b'))), ['B1 · 350兵\n在山河中城']);
  assert.deepEqual(buttons(page(crowded('home')('b'))), ['B1 · 350兵\n在东本营']);
  // The longest lines the rules allow — three digits, and a place of four characters — keep
  // their size; every place the rules define has a name of at most four characters.
  const longest = Math.max(...BATTLE_NODES.map(node => node.name.length));
  assert.equal(longest, 4, 'the longest place name');
  for (const node of BATTLE_NODES) keepsItsSize(`A1 · 400兵\n往${node.name}`);
  keepsItsSize('A1 · 400兵\n在山河中城');
});

test('the reason a battle ended is said from the side that reads it', () => {
  const { room } = onlineScreens();
  // The result panel as one side reads it: [title, the line under it, ...]; the panel a page shows
  // after a reload, which has no battle to draw, is asked for with `stored`.
  const shown = (side, winner, reason, stored = false) => {
    const players = room(side).players;
    const view = online(snapshots.won, { tab: 'network', room: stored
      ? { code: 'QINGHE', side, phase: 'ended', players, battle: null, result: { winner, reason } }
      : { ...room(side), phase: 'ended', battle: { ...onlineScreens().finished, side, winner, reason } } });
    const at = (x, y) => view.texts.find(box => box.layer === 'Page' && box.x === x && box.y === y).value;
    return [at(48, stored ? 450 : 1058), ...at(48, stored ? 540 : 1116).split('\n')];
  };
  // reason, the side that won, what side a reads [title, line], what side b reads.
  const cases = [
    ['surrender', 'a', ['此战告捷', '对方认输撤军'], ['整军再来', '你已认输撤军']],
    ['leave', 'b', ['整军再来', '你离开了战场'], ['此战告捷', '对方离开了战场']],
    ['disconnect', 'a', ['此战告捷', '对方断线超过了宽限时间'], ['整军再来', '你断线超过了宽限时间']],
    ['home', 'a', ['此战告捷', '攻破敌方大本营'], ['整军再来', '大本营被攻破']],
    ['score', 'b', ['整军再来', '对方据点积分达标'], ['此战告捷', '据点积分达标']],
    ['elimination', 'a', ['此战告捷', '敌军失去继续作战能力'], ['整军再来', '我军失去继续作战能力']],
    ['timeout', 'b', ['整军再来', '时间到，积分落后'], ['此战告捷', '时间到，积分领先']],
  ];
  for (const [reason, winner, fromA, fromB] of cases) for (const [side, read] of [['a', fromA], ['b', fromB]]) {
    assert.deepEqual(shown(side, winner, reason), [...read, '原统一档案与物资没有被消耗。'], `${reason}: side ${side} reads the result`);
    assert.deepEqual(shown(side, winner, reason, true), [...read, '已恢复服务器保存的终局结果。', '原统一档案与物资没有被消耗。'], `${reason}: side ${side} reads the stored result`);
  }
  // A draw reads the same on both sides, whichever of them looks.
  for (const [reason, line] of [['home', '双方大本营同时失守'], ['score', '双方同时达标'], ['elimination', '双方均无法继续作战'], ['timeout', '时间到，积分相同']])
    for (const side of ['a', 'b']) assert.deepEqual(shown(side, 'draw', reason), ['此战平局', line, '原统一档案与物资没有被消耗。'], `${reason} drawn: side ${side}`);
  // A battle nobody won is the same for both, and a reason the page does not know is shown as it is.
  for (const [reason, line] of [['both-disconnected', '双方断线，对局中止'], ['server restart', '服务器重启，对局已中断']])
    for (const stored of [false, true]) assert.deepEqual(shown('b', 'draw', reason, stored).slice(0, 2), ['此战平局', line], `${reason}: side b`);
  assert.equal(shown('a', 'a', 'unknown code')[1], 'unknown code');
  // A room that has no result to show says why it was interrupted.
  const interrupted = online(snapshots.won, { tab: 'network', room: { code: 'QINGHE', side: 'a', phase: 'ended', players: room('a').players, battle: null, reason: 'server restart' } });
  // The server's own reason for a room it lost already says that the match was interrupted: not twice.
  assert.equal(interrupted.texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 470).value, '服务器重启，对局已中断\n没有可恢复的终局记录，不自动授予胜利。');
  for (const [reason, first] of [['interrupted', '对局已中断：interrupted'], ['', '对局已中断：服务器会话结束']]) {
    const lost = { code: 'QINGHE', side: 'a', phase: 'ended', players: room('a').players, battle: null, ...(reason ? { reason } : {}) };
    const panel = online(snapshots.won, { tab: 'network', room: lost });
    assert.equal(panel.texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 470).value, `${first}\n没有可恢复的终局记录，不自动授予胜利。`, `${reason}: said once`);
  }
});

test('the page says while the other side is away: the room row, the line under the map and the orders panel', () => {
  const { match, finished } = onlineScreens();
  const notice = '对手连接中断：宽限内不回来，本战判你获胜。';
  // The sentence itself comes from the players the server reports to the side that reads.
  const heard = [{ side: 'a', ready: true, connected: true }, { side: 'b', ready: true, connected: true }];
  const away = [{ side: 'a', ready: true, connected: true }, { side: 'b', ready: true, connected: false }];
  assert.equal(foeAwayNotice(heard, 'a'), '');
  assert.equal(foeAwayNotice(heard, 'b'), '');
  assert.equal(foeAwayNotice(away, 'a'), notice, 'the other side is away');
  assert.equal(foeAwayNotice([{ side: 'a', ready: true, connected: false }, heard[1]], 'b'), notice, 'whoever of the two reads it');
  assert.equal(foeAwayNotice([heard[0]], 'a'), '', 'no other side in the room');
  assert.equal(foeAwayNotice([], 'a'), '', 'nobody in the room');
  const players = (side, otherAway, ready = true) => [{ side, ready, connected: true }, { side: side === 'a' ? 'b' : 'a', ready: true, connected: !otherAway }];
  const waiting = (side, otherAway, ready = true) => online(snapshots.won, { tab: 'network', room: { code: 'QINGHE', side, phase: 'waiting', players: players(side, otherAway, ready), battle: null } });
  const rows = view => [715, 795].map(y => view.texts.find(box => box.layer === 'Page' && box.x === 66 && box.y === y).value);
  assert.deepEqual(rows(waiting('a', false, false)), ['你 · 等待准备', '对手 · 已准备']);
  assert.deepEqual(rows(waiting('a', false)), ['你 · 已准备', '对手 · 已准备']);
  assert.deepEqual(rows(waiting('a', true, false)), ['你 · 等待准备', '对手 · 连接中断'], 'the other side is said to be away, whatever it had prepared');
  assert.deepEqual(rows(waiting('b', true)), ['对手 · 连接中断', '你 · 已准备'], 'the same, read from the other side');
  // A side that has not joined is not a side that went away.
  const alone = online(snapshots.won, { tab: 'network', room: { code: 'QINGHE', side: 'a', phase: 'waiting', players: [{ side: 'a', ready: false, connected: true }], battle: null } });
  assert.deepEqual(rows(alone), ['你 · 等待准备', '对手 · 尚未加入']);

  const field = (setup = {}) => online(snapshots.won, { tab: 'network', room: match({ players: players('a', false) }), selectedSquad: 'a1', battleNode: 'center', ...setup });
  const mapLine = view => view.texts.find(box => box.layer === 'Page' && box.x === 32 && box.y === 1374).value;
  const panelLine = view => view.texts.find(box => box.layer === 'Overlay' && box.x === 80 && box.size === 28 && box.w === 620 && box.h === 120).value;
  const latest = match('a').battle.events.at(-1);
  assert.ok(latest && latest !== notice);
  assert.equal(mapLine(field()), latest, 'the line under the map is the latest event while the other side is here');
  assert.equal(mapLine(field({ room: match({ players: players('a', true) }) })), notice, 'the line under the map says the other side is away');
  assert.equal(mapLine(field({ room: match({ side: 'b', players: players('b', true) }) })), notice, 'the same, read from the other side');
  assert.equal(mapLine(field({ room: match({ players: [heard[0]] }) })), latest, 'no other side in the room: the latest event');
  assert.equal(panelLine(field({ modal: 'battle-orders' })), latest);
  assert.equal(panelLine(field({ room: match({ players: players('a', true) }), modal: 'battle-orders' })), notice, 'the orders panel says it on its own line');
  const toasted = field({ room: match({ players: players('a', true) }), modal: 'battle-orders', toast: MESSAGES.toast });
  assert.equal(panelLine(toasted), MESSAGES.toast, 'a notice of our own is read first on the panel');
  assert.equal(mapLine(field({ room: match({ players: players('a', true) }), toast: MESSAGES.toast })), notice, 'the line under the map does not wait for a notice');
  // Our own network reminder takes the place of the line under the map, as it took the event line's.
  const reminded = field({ room: match({ players: players('a', true) }), netError: MESSAGES.netError });
  assert.equal(reminded.texts.some(box => box.value === notice), false, 'nothing is said under the network band');
  assert.equal(panelLine(field({ room: match({ players: players('a', true) }), modal: 'battle-orders', netError: MESSAGES.netError })), notice, 'the orders panel keeps its line beside its own reminder');
  // A finished match shows its result instead, whoever is away.
  const ended = field({ room: match({ phase: 'ended', battle: finished, players: players('a', true) }) });
  assert.equal(ended.texts.some(box => box.value === notice), false, 'a finished match shows no such line');
  assert.equal(ended.texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 1116).value, '对方认输撤军\n原统一档案与物资没有被消耗。');
});

test('online screens give every control 44 CSS pixels at 360x640 without overlap', () => {
  const { pages: pages_, dialogs } = onlineScreens();
  for (const [name, view, expected, server, band] of pages_) {
    assertTargets(name, view, expected);
    for (const kind of ['toast', 'saveError']) {
      // Server progress never writes to local storage, so a save trouble is not a
      // battlefield state; the orders row there is checked against the other two.
      if (kind === 'saveError' && view.ctx.serverView?.room?.battle?.status === 'playing') continue;
      assertFeedback(name, view, kind);
    }
    if (server) assertFeedback(name, view, 'netError', { band });
  }
  for (const [name, view, expected] of dialogs) {
    assertTargets(name, view, expected);
    assert.equal(view.controls.has('next-day'), false, `${name}: page actions are not reachable behind the dialog`);
  }
  // The panel's own reminder keeps its full-height retry beside the orders.
  const panel = dialogs[0][1];
  panel.ctx.netError = MESSAGES.netError; panel.draw();
  assert.deepEqual(ids(panel), ['battle-merge', 'battle-recruit', 'battle-recruit-count', 'battle-split', 'battle-surrender', 'battle-unit', 'close-battle-orders', 'network-retry'].sort());
  assertTargets('network orders panel with reminder', panel, ['network-retry']);
});

test('the network reminder always leaves a full-height retry that hits nothing else', () => {
  const click = (view, id) => { const control = view.controls.get(id); assert.ok(control, `${id} is drawn`); assert.equal(control.enabled, true, `${id} is enabled`); control.run(); return view; };
  const retry = view => { const control = view.controls.get('network-retry'); assert.ok(control, 'retry is drawn'); assert.ok(cssSize(control) >= 44, `retry is ${cssSize(control)} CSS pixels`); return control; };
  // A campaign page: the band takes the feedback zone above the footer.
  let view = screen(snapshots.firstRegion, { online: true });
  assert.equal(view.controls.has('network-retry'), false, 'no retry without a reminder');
  view.ctx.netError = MESSAGES.netError; view.draw();
  assert.equal(retry(view).y + view.controls.get('network-retry').h, FOOTER_TOP - 2, 'the retry ends just above the footer');
  click(view, 'network-retry'); assert.deepEqual(view.retried, [true], 'the retry asks the server again');
  // The battlefield keeps both orders; they move up so the band never lands on them.
  const room = matchFixture();
  view = online(snapshots.won, { tab: 'network', room: room('a'), selectedSquad: 'a1', battleNode: 'center' });
  const [move, orders, event] = ['battle-move', 'battle-orders'].map(id => view.controls.get(id)).concat(view.texts.find(box => box.layer === 'Page' && box.w === 716 && box.h === 48));
  assert.ok(event && event.y === 1374, 'the latest battlefield event is shown above the footer');
  view.ctx.netError = MESSAGES.netError; view.draw();
  for (const id of ['battle-move', 'battle-orders']) {
    const control = view.controls.get(id);
    assert.ok(control.y + control.h <= FEEDBACK_TOP - 2, `${id} ends above the network band (${control.y}+${control.h})`);
    assert.ok(cssSize(control) >= 44, `${id} keeps its size`);
  }
  assert.ok(view.controls.get('battle-move').y < move.y && view.controls.get('battle-orders').y < orders.y, 'both orders moved up');
  assert.equal(view.texts.some(box => box.layer === 'Page' && box.w === 716 && box.h === 48), false, 'the event line gives way to the band');
  assert.match(view.texts.find(box => box.layer === 'Page' && box.value.startsWith('目标：')).value, /^目标：[^\n]+$/, 'the target line folds into one');
  click(view, 'network-retry'); assert.deepEqual(view.retried, [true]);
  view.ctx.netError = ''; view.draw();
  assert.equal(view.controls.get('battle-move').y, move.y, 'the orders return to their place');
  // Archive views are full: the second action of each view yields to the retry meanwhile.
  const waiting = { code: 'QINGHE', side: 'a', phase: 'waiting', players: [{ side: 'a', ready: false, connected: true }], battle: null };
  for (const [name, setup, yields] of [['archive summary', { archiveView: 'summary' }, 'archive-new-campaign'], ['archive editor', { archiveView: 'loadout' }, 'loadout-to-room']]) {
    view = online(snapshots.won, { tab: 'archives', room: waiting, ...setup });
    assert.ok(view.controls.has(yields), `${name}: ${yields} is drawn without a reminder`);
    view.ctx.netError = MESSAGES.netError; view.draw();
    assert.equal(view.controls.has(yields), false, `${name}: ${yields} yields to the retry`);
    assert.equal(retry(view).x, 508, `${name}: the retry takes the second action's place`);
    click(view, 'network-retry'); assert.deepEqual(view.retried, [true]);
    view.ctx.netError = ''; view.draw();
    assert.ok(view.controls.has(yields), `${name}: ${yields} returns once the reminder is gone`);
    assert.equal(view.controls.has('network-retry'), false);
  }
});

test('campaign controls still issue the same commands after the layout change', () => {
  const click = (view, id) => { const control = view.controls.get(id); assert.ok(control, `${id} is drawn`); assert.equal(control.enabled, true, `${id} is enabled`); control.run(); return view; };
  const last = view => view.actions.at(-1);

  let view = screen(snapshots.start); // first day: every footer action and the farm upgrade are available
  // The day advance is the most used control; the automatic toggle must not sit beside it.
  const [advance, menu, automatic] = ['next-day', 'pause', 'auto'].map(id => view.controls.get(id));
  assert.ok(advance.x + advance.w <= menu.x && menu.x + menu.w <= automatic.x, 'the pause menu separates the day advance from the automatic toggle');
  const day = view.ctx.state.day;
  click(view, 'next-day');
  assert.deepEqual(last(view), { notify: false, command: { type: 'campaign', action: 'day' }, ok: true, message: last(view).message });
  assert.equal(view.ctx.state.day, day + 1);
  click(view, 'auto'); assert.equal(view.ctx.auto, true);
  click(view, 'auto'); assert.equal(view.ctx.auto, false);
  view.ctx.saveError = 'x'; view.draw(); click(view, 'auto'); assert.deepEqual(view.saved, ['persist']); view.ctx.saveError = '';
  click(view, 'pause'); assert.equal(view.ctx.paused, true);
  view.draw(); click(view, 'resume'); assert.equal(view.ctx.paused, false); view.draw();
  click(view, 'ledger'); assert.equal(view.ctx.modal, 'ledger');
  view.draw(); click(view, 'ledger:region:4'); assert.equal(view.ctx.ledgerRegion, 4);
  view.draw(); click(view, 'close-ledger'); assert.equal(view.ctx.modal, ''); view.draw();
  click(view, 'help'); assert.equal(view.ctx.modal, 'help');
  view.draw(); click(view, 'close'); assert.equal(view.ctx.modal, ''); view.draw();
  click(view, 'build');
  assert.deepEqual(last(view).command, { type: 'campaign', action: 'build', id: 'farm' }); assert.equal(last(view).notify, true);
  for (const tab of ['world', 'army', 'chronicle', 'archives', 'network', 'home']) click(view, `tab:${tab}`);

  view = screen(snapshots.firstRegion, { tab: 'world', region: 1, siteId: 'r2-bandit' });
  click(view, 'tactic:ambush'); assert.equal(view.ctx.tactic, 'ambush');
  click(view, 'site:r2-village'); assert.equal(view.ctx.siteId, 'r2-village');
  click(view, 'region:4'); assert.equal(view.ctx.region, 4); assert.equal(rules.SITES.find(site => site.id === view.ctx.siteId).region, 4);
  view.ctx.siteId = 'r2-bandit'; view.ctx.tactic = 'steady'; view.draw();
  click(view, 'attack'); assert.deepEqual(view.ctx.busy, { siteId: 'r2-bandit', tactic: 'steady', elapsed: 0 });
  const restless = clone(snapshots.firstRegion); restless.owned['r1-city'] = 50; //安抚 is only offered below full order
  view = screen(restless, { tab: 'world', region: 0, siteId: 'r1-city' });
  click(view, 'pacify'); assert.deepEqual(last(view).command, { type: 'campaign', action: 'pacify', id: 'r1-city' });

  view = screen(snapshots.firstRegion, { tab: 'army' });
  click(view, 'recruit:militia'); assert.deepEqual(last(view).command, { type: 'campaign', action: 'recruit', id: 'militia', count: 5 });

  const undecided = clone(snapshots.firstRegion); delete undecided.policies['0']; // first city taken, route not chosen yet
  view = screen(undecided, { tab: 'chronicle' });
  click(view, 'chronicle:logs'); assert.equal(view.ctx.chroniclePage, 'logs');
  view.draw(); click(view, 'chronicle:regions'); view.draw();
  click(view, 'policy:0'); assert.equal(view.ctx.modal, 'policy'); assert.equal(view.ctx.region, 0);
  view.draw(); click(view, 'policy:military'); assert.equal(view.ctx.policyChoice, 'military');
  click(view, 'confirm-policy');
  assert.deepEqual(last(view).command, { type: 'campaign', action: 'policy', region: 0, policy: 'military' }); assert.equal(last(view).notify, true);
  assert.equal(undecided.policies['0'], undefined, 'the screen does not change the campaign itself');
  view = screen(snapshots.firstRegion, { modal: 'policy', region: 0 }); click(view, 'cancel-policy'); assert.equal(view.ctx.modal, '');
  view = screen(snapshots.firstRegion, { tab: 'chronicle' }); click(view, 'rewind'); assert.equal(view.ctx.modal, 'rewind');
  view.draw(); click(view, 'cancel-rewind'); assert.equal(view.ctx.modal, ''); view.draw();
  click(view, 'reset'); assert.equal(view.ctx.modal, 'reset');
  view.draw(); click(view, 'cancel'); assert.equal(view.ctx.modal, ''); view.draw();
  click(view, 'reset'); view.draw(); click(view, 'confirm-reset'); assert.equal(view.ctx.modal, ''); assert.equal(view.ctx.tab, 'home');

  view = screen(snapshots.firstRegion, { online: true, serverView: { room: { phase: 'waiting' } } });
  click(view, 'go-battle'); assert.equal(view.ctx.tab, 'network');
});

test('the header states where progress is saved on every page', () => {
  const header = view => view.texts.filter(box => box.layer === 'Page' && box.y >= 118 && box.y <= 130).map(box => box.value);
  for (const tab of ['home', 'world', 'army', 'chronicle']) {
    let view = screen(snapshots.firstRegion, { tab });
    assert.deepEqual(header(view), ['本地模式 · 档案未经服务器认证'], `${tab}: local mode is stated`);
    view = screen(snapshots.firstRegion, { tab, online: true, serverView: { room: null } });
    assert.deepEqual(header(view), ['本机服务器模式 · 公共战场不随菜单/后台暂停'], `${tab}: server mode is stated`);
    view.ctx.saveError = '存档无法安全保存，请保留页面。'; view.draw();
    assert.deepEqual(header(view), ['存档异常 · 详见页面下方提示'], `${tab}: save trouble is stated`);
    assert.ok(view.texts.some(box => box.value === view.ctx.saveError), `${tab}: the save error itself is shown`);
  }
});

test('no text is shrunk by its box, and no label is below 19 design pixels', () => {
  // Sizes in the source are ceilings: the engine shrinks whatever does not fit its box.
  // Every screen in screen-scenarios.mjs is checked with the estimate in text-fit.mjs, so
  // a long message in a small box fails here instead of becoming unreadable on a phone.
  const report = textReport();
  const describe = entry => `${entry.declared}→${entry.rendered} ${entry.w}x${entry.h} “${entry.value.slice(0, 30)}” [${entry.where.join(', ')}]`;
  assert.ok(report.total > 400, `the report covers the screens (${report.total} text boxes)`);
  assert.deepEqual(report.fonts, FONTS.map(([font]) => font), 'every box is read in both fonts');
  assert.deepEqual(report.shrunk.map(describe), [], 'text that the engine would shrink below its declared size');
  assert.deepEqual(report.small.filter(entry => entry.rendered < 19).map(describe), [], 'labels below 19 design pixels');
  // No box is so short for its size that its single line would crowd the glyphs.
  const crowded = [];
  for (const [name, view, dialog] of textScreens()) for (const box of view.texts) {
    if (box.value && box.h < box.size * 1.15) crowded.push(`${name}: ${box.size}px in ${box.h}px “${box.value.slice(0, 30)}”`);
  }
  assert.deepEqual(crowded, [], 'boxes shorter than 1.15 times their size');
});

test('a line height never forces a shrink', () => {
  assert.equal(lineHeightOf(31, 40), 40, 'one line takes a box shorter than its natural line');
  assert.equal(lineHeightOf(23, 65), 32, 'two lines share a box that is one pixel short');
  assert.equal(lineHeightOf(24, 24 * 1.5), 34, 'the default box (size × 1.5) keeps the natural line');
  assert.equal(lineHeightOf(22, 93), 31, 'three natural lines');
  assert.equal(lineHeightOf(20, 43), 28, 'a box too short for two roomy lines stays one natural line');
  assert.equal(lineHeightOf(22, 114), 28, 'four roomy lines share the home card note');
  assert.deepEqual(lineHeightAssignments(), ['this.lineHeight(size, h)'], 'every label takes its line height from the rule, with its own box height');
  // Properties of the rule, for every size and box height: a line is natural or at least 1.15
  // times the size (unless the box itself is shorter); the natural line is given up only for a
  // box that holds more lines than natural ones; the lines that fit at this height fill the box
  // without room for one more. So a text is shrunk only when it needs more lines than the box
  // was divided into, never because the lines were made too tall or too few for the box.
  for (let size = 10; size <= 64; size += 2) for (let h = 10; h <= 300; h += 3) {
    const natural = Math.ceil(size * 1.4), line = lineHeightOf(size, h), fit = Math.floor(h / line);
    assert.ok(line >= 1 && line <= natural && line <= h, `${size}px in ${h}px: line height ${line}`);
    assert.ok(line >= Math.min(Math.floor(size * 1.15), h), `${size}px in ${h}px: lines crowd the glyphs (${line})`);
    assert.ok(line === natural || fit > h / natural, `${size}px in ${h}px: ${fit} lines of ${line} give up the natural line in a box that holds only ${(h / natural).toFixed(2)} natural lines`);
    assert.ok(fit * line <= h && (fit + 1) * line > h, `${size}px in ${h}px: ${fit} lines of ${line} do not fill the box`);
  }
});

test('a squad cost keeps every amount with its resource on two balanced lines', () => {
  // The army cards say what five soldiers cost. Written as one paragraph, the last amount
  // wrapped alone onto a second line (“… 银两 / 40”); the list is now cut after a separator.
  const view = screen(snapshots.firstRegion, { tab: 'army' });
  rules.UNITS.forEach((unit, i) => {
    const x = 24 + i % 2 * 374 + 20, y = 580 + Math.floor(i / 2) * 368 + 164;
    const box = view.texts.find(text => text.layer === 'Page' && text.x === x && text.y === y);
    assert.ok(box, `${unit.name}: the cost line is drawn`);
    const items = rules.RESOURCE_KEYS.filter(key => unit.cost[key]).map(key => `${RESOURCE_NAMES[key]} ${unit.cost[key] * 5}`);
    const half = Math.ceil(items.length / 2), lines = box.value.split('\n');
    assert.equal(lines[0], `每队5名：${items.slice(0, half).join(' · ')}`, `${unit.name}: the first line`);
    assert.equal(lines[1], items.slice(half).join(' · '), `${unit.name}: the second line`);
    assert.equal(lines.length, 2, `${unit.name}: two lines`);
    for (const line of lines) {
      assert.ok(lineWidth(line, box.size) <= box.w, `${unit.name}: “${line}” fits its line`);
      assert.equal(renderedSize(line, box.w, box.h, box.size, box.lineHeight), box.size, `${unit.name}: not shrunk`);
    }
  });
});

test('the battle forecast is coloured by its risk', () => {
  // Under the tactics the page says whether the fight is a clear win, a costly one or a
  // likely defeat. The words carry the verdict; the colour lets it be told at a glance.
  const line = (state, setup) => screen(state, setup).texts.find(box => box.layer === 'Page' && box.x === 46 && box.y === 1138);
  const seen = new Set();
  for (const [name, state, setup] of campaignPages()) {
    if (setup.tab !== 'world' || state.owned[setup.siteId] !== undefined) continue; // an owned site shows no forecast
    const box = line(state, setup);
    assert.ok(box, `${name}: the forecast is drawn`);
    const tactic = setup.tactic ?? 'steady';
    const ratio = rules.forecast(state, setup.siteId, tactic).ratio;
    const expected = rules.attackReason(state, setup.siteId, tactic) ? '#muted' : ratio >= 1.3 ? '#owned' : ratio >= 1 ? '#ink' : '#red';
    assert.equal(box.color, expected, `${name}: “${box.value.slice(0, 18)}”`);
    seen.add(expected);
  }
  assert.deepEqual([...seen].sort(), ['#ink', '#muted', '#owned', '#red'], 'the inspected states meet every verdict');
});

test('a window too small for the sheet is told so over every control', () => {
  // Held sideways, in a split screen or in a short window the sheet is scaled until nothing can
  // be read. The game then covers everything with one notice. Nothing underneath answers until
  // the window grows again or the player goes on, and nothing underneath has changed by then.
  const room = matchFixture();
  const waiting = { code: 'QINGHE', side: 'a', phase: 'waiting', players: [{ side: 'a', ready: false, connected: true }], battle: null };
  const cases = [
    ['campaign page', screen(snapshots.firstRegion)],
    ['pause dialog', screen(snapshots.firstRegion, { paused: true })],
    ['battlefield', online(snapshots.won, { tab: 'network', room: room('a') })],
    ['orders panel', online(snapshots.won, { tab: 'network', room: room('a'), modal: 'battle-orders' })],
    ['waiting room', online(snapshots.won, { tab: 'network', room: waiting })],
    ['archive editor', online(snapshots.won, { tab: 'archives', archiveView: 'loadout' })],
  ];
  // The game's own rule for a touch: the last control registered that contains the point.
  const takes = (view, x, y) => [...view.ctx.hits].reverse().find(hit => x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h)?.id;
  for (const [name, view] of cases) {
    assert.equal(view.controls.has('window-notice'), false, `${name}: no notice in an ordinary window`);
    const expected = ids(view), kept = JSON.stringify([view.ctx.state, view.ctx.modal, view.ctx.paused]);
    view.ctx.windowSmall = true; view.draw();
    assert.deepEqual(view.ctx.hits.slice(-2).map(hit => hit.id), ['window-notice', 'window-continue'], `${name}: the notice and its one button come after every other control`);
    const cover = view.controls.get('window-notice');
    assert.deepEqual([cover.x, cover.y, cover.w, cover.h], [0, 0, WIDTH, HEIGHT], `${name}: the notice covers the whole sheet`);
    for (const id of expected) {
      const control = view.controls.get(id);
      assert.ok(['window-notice', 'window-continue'].includes(takes(view, control.x + control.w / 2, control.y + control.h / 2)), `${name}: ${id} still takes a touch in the middle of it`);
    }
    view.controls.get('window-notice').run();
    assert.equal(JSON.stringify([view.ctx.state, view.ctx.modal, view.ctx.paused]), kept, `${name}: touching the notice changes nothing`);
    assert.equal(view.actions.length, 0, `${name}: the notice sends no order`);
    view.controls.get('window-continue').run();
    assert.equal(view.ctx.windowDismissed, true, `${name}: going on is remembered`);
    assert.equal(view.ctx.hits.some(hit => hit.id === 'window-notice'), false, `${name}: the notice is gone at once`);
    view.draw();
    assert.deepEqual(ids(view), expected, `${name}: every control of the screen is back`);
    assert.equal(JSON.stringify([view.ctx.state, view.ctx.modal, view.ctx.paused]), kept, `${name}: the game underneath is as it was`);
  }
  let view = screen(snapshots.firstRegion, { windowSmall: true });
  view.controls.get('window-continue').run(); view.draw();
  view.controls.get('next-day').run();
  assert.equal(view.ctx.state.day, snapshots.firstRegion.day + 1, 'the campaign answers again once the player has gone on');
  // The notice is drawn in sheet units, so it must be large to stay readable at the scale of a
  // phone held sideways (844x390 is a large one), and its button a full-size target at the
  // scale of a small one (568x320).
  const notice = screen(snapshots.firstRegion, { windowSmall: true });
  const words = notice.texts.filter(box => box.layer === 'WindowNotice');
  assert.deepEqual(words.map(box => box.value), ['画面太小', '字会小到看不清。', '手机请转回竖屏，\n或退出分屏；\n电脑请把窗口拉大。', '游戏不会因此暂停。']);
  assert.equal(notice.controls.get('window-continue').label, '仍然继续', 'one way on, in plain words');
  for (const box of words) {
    assert.ok(box.size * sheetScale(844, 390) >= 12, `“${box.value.slice(0, 8)}” is ${(box.size * sheetScale(844, 390)).toFixed(1)} CSS pixels sideways`);
    assert.equal(renderedSize(box.value, box.w, box.h, box.size, box.lineHeight), box.size, `“${box.value.slice(0, 8)}” is shrunk by its box`);
  }
  assert.ok(words[0].size > words[1].size * 2, 'the title stands out');
  const goOn = notice.controls.get('window-continue');
  assert.ok(Math.min(goOn.w, goOn.h) * sheetScale(568, 320) >= 44, `going on is ${(Math.min(goOn.w, goOn.h) * sheetScale(568, 320)).toFixed(1)} CSS pixels on a small phone held sideways`);
  assert.ok(goOn.enabled, 'going on can always be chosen');
});

test('the sheet rule tells a phone held sideways from the smallest portrait window', () => {
  // Portrait phones down to the 320x568 one seen under the browser's bars, tablets and desktop
  // windows: the sheet is readable, if small, and nothing covers it.
  const fine = [[320, 568], [320, 504], [360, 640], [360, 512], [375, 667], [390, 844], [412, 915], [430, 932], [768, 1024], [1024, 768], [1280, 900], [1280, 600], [1920, 1080], [500, 500]];
  // Phones held sideways (even with no browser bars), split screens, a short or a narrow window.
  const small = [[844, 390], [844, 340], [932, 430], [915, 412], [740, 360], [667, 375], [568, 320], [390, 422], [412, 457], [360, 320], [1280, 450], [200, 900], [400, 250]];
  for (const [width, height] of fine) assert.equal(sheetTooSmall(width, height), false, `${width}x${height}`);
  for (const [width, height] of small) assert.equal(sheetTooSmall(width, height), true, `${width}x${height}`);
  // The rule is the sheet's own height, whichever side of the window is tighter; a window that
  // grows never makes the sheet smaller.
  for (let width = 100; width <= 2000; width += 20) for (let height = 100; height <= 1200; height += 7) {
    const scale = Math.min(width / 780, height / 1688);
    assert.equal(sheetScale(width, height), scale, `${width}x${height}: scale`);
    assert.equal(sheetTooSmall(width, height), height < 460 || width < 460 * 780 / 1688, `${width}x${height}`);
    assert.ok(sheetScale(width + 10, height + 10) >= scale - 1e-12, `${width}x${height}: a larger window gives a smaller sheet`);
  }
  assert.deepEqual([SHEET.width, SHEET.height], [WIDTH, HEIGHT], 'the rule knows the sheet the screens are drawn on');
  assert.equal(SHORTEST_SHEET, 460);
  const script = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  assert.match(script, /view\.setDesignResolutionSize\(W, H, ResolutionPolicy\.SHOW_ALL\);/, 'the sheet is fitted to the window, never cropped');
});

test('the notice follows the window: measured at start and on every resize, released on destroy', () => {
  const source = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const onLoad = source.slice(source.indexOf('  onLoad() {'), source.indexOf('  onDestroy() {'));
  const onDestroy = source.slice(source.indexOf('  onDestroy() {'), source.indexOf('  private hide()'));
  assert.match(onLoad, /this\.ready = true;\n\s+this\.windowSmall = this\.windowTooSmall\(\); screen\.on\('window-resize', this\.refit, this\);/, 'a game opened in a small window shows the notice at once, and follows the window from then on');
  assert.match(onDestroy, /screen\.off\('window-resize', this\.refit, this\);/, 'the listener is released with the game');
  // The read-only snapshot is how a browser test sees the notice; it changes nothing itself.
  assert.match(source.slice(source.indexOf('  getSnapshot() {')), /window: \{ small: this\.windowSmall, dismissed: this\.windowDismissed \},/, 'the snapshot says whether the notice is up');
  // The two rules, run here as written with a stand-in window and a stand-in renderer.
  const body = name => { const rule = source.match(new RegExp(`  private ${name}\\(\\) \\{([\\s\\S]*?)\\n  \\}`)); assert.ok(rule, `${name} is a method of its own`); return new Function('screen', 'sheetTooSmall', rule[1]); };
  const dense = { windowSize: { width: 844 * 2, height: 390 * 2 }, devicePixelRatio: 2 }; // a phone that draws two device pixels per CSS pixel
  const plain = { windowSize: { width: 390, height: 844 }, devicePixelRatio: 1 };
  const measure = body('windowTooSmall');
  assert.equal(measure.call({}, dense, sheetTooSmall), true, 'held sideways on a dense screen');
  assert.equal(measure.call({}, plain, sheetTooSmall), false, 'upright');
  assert.equal(measure.call({}, { windowSize: { width: 844, height: 390 }, devicePixelRatio: 0 }, sheetTooSmall), true, 'a window that reports no pixel ratio is measured as it is');
  const game = { windowSmall: false, windowDismissed: false, renders: 0, small: false, windowTooSmall() { return this.small; }, render() { this.renders++; } };
  const refit = body('refit');
  refit.call(game); assert.deepEqual([game.windowSmall, game.renders], [false, 0], 'nothing to change in an ordinary window');
  game.small = true; refit.call(game); assert.deepEqual([game.windowSmall, game.renders], [true, 1], 'the notice comes when the window turns small');
  refit.call(game); assert.equal(game.renders, 1, 'a window that stays small redraws nothing');
  game.windowDismissed = true; refit.call(game); assert.equal(game.renders, 1);
  game.small = false; refit.call(game); assert.deepEqual([game.windowSmall, game.windowDismissed, game.renders], [false, false, 2], 'the notice goes when the window grows, and going on ends with it');
  refit.call(game); assert.equal(game.renders, 2, 'a window that stays large redraws nothing');
  game.small = true; refit.call(game); assert.deepEqual([game.windowSmall, game.renders], [true, 3], 'the next small window brings the notice back');
});

test('the page asks the server for the view once a second at most, from the frames and from a browser timer alike', async () => {
  const source = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  // The three rules as written, run with a stand-in clock, a stand-in browser and stand-in timers.
  const method = name => { const rule = source.match(new RegExp(`  (private ${name}\\(.*\\) \\{[\\s\\S]*?\\n  \\})`)); assert.ok(rule, `${name} is a method of its own`); return rule[1]; };
  let clock = 0;
  const timers = [];
  const standIns = {
    Date: { now: () => clock }, sys: { isBrowser: true },
    setInterval: (run, ms) => { const timer = { run, ms, cleared: false }; timers.push(timer); return timer; },
    clearInterval: timer => { assert.equal(timers.filter(one => one === timer).length, 1, 'a timer this page made'); assert.equal(timer.cleared, false, 'cleared once'); timer.cleared = true; },
  };
  const classText = `${stripTypeScriptTypes(`class Page {\n${['pollWhenDue', 'startHeartbeat', 'stopHeartbeat'].map(method).join('\n')}\n}`)}\nreturn Page.prototype;`;
  const make = (instead = {}) => new Function(...Object.keys(standIns), classText)(...Object.keys(standIns).map(name => Object.hasOwn(instead, name) ? instead[name] : standIns[name]));
  const rules = make();
  const ask = rules.pollWhenDue, start = rules.startHeartbeat, stop = rules.stopHeartbeat;
  const settle = async () => { for (let turn = 0; turn < 10; turn++) await Promise.resolve(); };
  // A page with the three rules of the class above, and a stand-in link to the server: the page is
  // its own link, asked through poll().
  const page = () => {
    const state = Object.assign(Object.create(rules), { online: true, ready: true, network: null, nextPollAt: 0, pollBusy: false, netBusy: false, heartbeat: null, busy: null, editingCode: false, netError: '', hasPending: false, asks: 0, views: [], drawn: 0,
      answer: n => Promise.resolve(n), poll() { this.asks++; return this.answer(this.asks); }, applyServer(view) { this.views.push(view); }, render() { this.drawn++; } });
    state.network = state; return state;
  };
  // From the frames: once a second at most, counted from the ask, not from the answer.
  const frames = page();
  ask.call(frames, 0); assert.deepEqual([frames.asks, frames.pollBusy], [1, true]);
  ask.call(frames, 100); ask.call(frames, 999); assert.equal(frames.asks, 1, 'not twice within a second');
  await settle(); assert.deepEqual([frames.views, frames.drawn, frames.pollBusy, frames.netError], [[1], 1, false, ''], 'the view is applied and drawn when the answer comes');
  ask.call(frames, 1000); assert.equal(frames.asks, 2, 'due again one second after the last ask');
  // An answer that does not come holds the next ask; so does an order in flight.
  const silent = page(); silent.answer = () => new Promise(() => {});
  ask.call(silent, 0); ask.call(silent, 5000); ask.call(silent, 5000); assert.equal(silent.asks, 1, 'no second ask while one is unanswered');
  const ordering = page(); ordering.netBusy = true; ask.call(ordering, 0); assert.equal(ordering.asks, 0, 'never over an order in flight');
  // Not online, or nothing to ask with: nothing is asked.
  const local = page(); local.online = false; ask.call(local, 0); assert.equal(local.asks, 0, 'not online');
  const bare = page(); bare.network = null; ask.call(bare, 0); assert.equal(bare.asks, 0, 'nothing to ask with');
  // The drawing goes with the frames as before: a view that comes while the page draws a battle or holds the room code is applied, not drawn.
  const moving = page(); moving.busy = {}; ask.call(moving, 0); await settle(); assert.deepEqual([moving.views, moving.drawn], [[1], 0]);
  const typing = page(); typing.editingCode = true; ask.call(typing, 0); await settle(); assert.deepEqual([typing.views, typing.drawn], [[1], 0]);
  // An answer that fails says so on the page, does not hold the next ask, and the words go once an answer comes.
  const lost = page(); lost.answer = () => Promise.reject(new Error('offline')); ask.call(lost, 0); await settle();
  assert.deepEqual([lost.drawn, lost.netError, lost.pollBusy], [1, '连接中断，正在重连；共享战场继续。', false]);
  ask.call(lost, 1000); assert.equal(lost.asks, 2, 'asked again a second after a failed ask'); await settle();
  lost.answer = n => Promise.resolve(n); ask.call(lost, 2000); await settle(); assert.deepEqual([lost.asks, lost.views, lost.netError], [3, [3], '']);

  // The timer: made once with the page in a browser, asking only once the page is ready.
  clock = 0; timers.length = 0;
  const away = page();
  start.call(away, standIns.sys, standIns.setInterval); start.call(away, standIns.sys, standIns.setInterval);
  assert.deepEqual(timers.map(timer => [timer.ms, timer.cleared]), [[1000, false]], 'one timer of one second, however often it is started');
  const tick = () => { clock += 1000; for (const timer of timers) if (!timer.cleared) timer.run(); };
  away.ready = false; tick(); assert.deepEqual([away.asks, clock], [0, 1000], 'nothing before the page is ready');
  away.ready = true; tick(); await settle();
  assert.deepEqual([away.asks, clock, away.views, away.drawn, away.pollBusy], [1, 2000, [1], 1, false], 'then once a second, applied and drawn like an answer to the frames');
  // A page that gets no frames at all is asked for every second for as long as it is away.
  for (let second = 3; second <= 12; second++) { tick(); await settle(); assert.deepEqual([away.asks, clock], [second - 1, second * 1000], `second ${second} without frames`); }
  // Frames and timer share the one ask a second: whichever comes first takes it, the other waits.
  clock = 12400; ask.call(away); assert.equal(away.asks, 11, 'the frames do not add to what the timer asked in the same second');
  clock = 13000; ask.call(away); assert.equal(away.asks, 12, 'the frames take the next second themselves'); await settle();
  timers[0].run(); assert.equal(away.asks, 12, 'and the timer, coming right after them, waits');
  // An answer that does not come holds the timer's next ask too.
  away.answer = () => new Promise(() => {}); tick(); assert.equal(away.asks, 13); tick(); tick(); assert.equal(away.asks, 13, 'no second ask from the timer while one is unanswered');
  stop.call(away, standIns.clearInterval); assert.deepEqual([timers[0].cleared, away.heartbeat], [true, null], 'released with the page');
  stop.call(away, standIns.clearInterval); assert.equal(timers.filter(timer => timer.cleared).length, 1, 'releasing twice clears nothing twice');
  // Not online: the timer asks nothing. Outside a browser, or without timers: none is made.
  const idle = page(); idle.online = false; start.call(idle, standIns.sys, standIns.setInterval); idle.ready = true;
  tick(); assert.equal(idle.asks, 0, 'not online');
  stop.call(idle, standIns.clearInterval);
  const native = page();
  make({ sys: { isBrowser: false } }).startHeartbeat.call(native); make({ setInterval: undefined }).startHeartbeat.call(native);
  assert.equal(native.heartbeat, null, 'no timer outside a browser, or where there are none');
  assert.equal(timers.length, 2, 'no timer outside a browser, or without timers');
  assert.doesNotThrow(() => stop.call(page(), standIns.clearInterval), 'a page that never made one releases nothing');

  // Where the three are wired: the timer starts with the page once it is ready, is released with it, and the frames ask too.
  const onLoad = source.slice(source.indexOf('  onLoad() {'), source.indexOf('  onDestroy() {')), onDestroy = source.slice(source.indexOf('  onDestroy() {'), source.indexOf('  private hide()'));
  assert.match(onLoad, /this\.ready = true;\n[^\n]*\n\s+this\.startHeartbeat\(\);\n/, 'the timer starts with the page, once the page is ready');
  assert.match(onDestroy, /this\.stopHeartbeat\(\);/, 'and is released with it');
  assert.match(source, /\n  update\(dt: number\) \{[\s\S]*?\n    if \(this\.online\) this\.pollWhenDue\(\);\n/, 'the frames ask from their update');
  assert.doesNotMatch(source, /pollClock/, 'nothing is counted in frames any more');
});

// The readings of the four tests below: both fonts of text-fit.mjs, and each with its Latin part five
// percent narrower and wider — a margin around a measured font, which catches a line that runs a few
// hundredths of an em under the width of its box.
const READINGS = FONTS.flatMap(([font, widths]) => [[font, widths, 1], [font, scaled(widths, 0.95), 0.95], [font, scaled(widths, 1.05), 1.05]]);
const reading = ([font, , by]) => `${font}${by === 1 ? '' : ` with its Latin part ${by < 1 ? 'narrower' : 'wider'} by five percent`}`;
const withoutClosing = line => line.replace(/[!,.:;'}\]%\?>、‘“》？。，！]+$/, '');
// The words of such an end: an amount is one word, its digits with the comma or the dot among them, as a run of
// letters and digits is; any other character is one. The closing marks are gone before it is counted. “7048。”
// is two em and a fifth wide in Noto Sans SC, and one word: by width alone it passed, and the note of the home
// card ended with it on the 046 build.
const wordCount = line => (line.match(/[\dA-Za-z,.]+|\S/g) ?? []).length;
// Closing marks the engine does not carry down to the line before — its list has “。” and “，”, not “；” or “：” —
// so that a line may begin with one of these; the rule wants none to.
const LINE_START = /^[；：）】”’〕〉」』]/;
// What the rule finds on the lines a paragraph was broken into: nothing where it holds.
const faultsOf = (lines, size, widths) => [
  ...(lines.length > 1 && (wordCount(withoutClosing(lines.at(-1))) < 2 || lineWidth(withoutClosing(lines.at(-1)), size, widths) < size * 2 - 0.01)
    ? [`ends with “${lines.at(-1)}”`] : []),
  // Where two lines meet inside an amount: the engine takes a run of digits for one word and the separator, or the
  // dot, for another, so a line may break after either.
  ...lines.flatMap((line, i) => i < lines.length - 1 && /[\d,.]$/.test(line) && /^[\d,]/.test(lines[i + 1]) ? [`broken between “${line}” and “${lines[i + 1]}”`] : []),
  ...lines.slice(1).filter(line => LINE_START.test(line)).map(line => `a line starts with “${line}”`),
];

test('no wrapped text leaves one character alone on its last line', () => {
  // A paragraph that wraps keeps two words at least on its last line — an amount is one — and two em at least,
  // in every box it is drawn in, in every reading; no amount is broken between its lines, and no line begins
  // with a closing mark the engine does not carry down. The engine never starts a line with a closing mark of
  // its own list: it carries the character before it,
  // which is how a single character comes to stand with its full stop at the end of a line ("…出征配" /
  // "置。"). Read at the size the engine draws the text at: one above its written size whenever the box has a
  // line to spare, and at that size a line breaks a character or two sooner — the sentence of the unified
  // land was one line at 22 in the home card's note and left "置。" alone at 23, as the 045 build showed.
  assert.equal(READINGS.length, 6, 'both fonts, each with its Latin part five percent narrower and wider');
  assert.deepEqual(READINGS.filter(([, , by]) => by === 1).map(([font]) => font), FONTS.map(([font]) => font), 'and each font as measured');
  // The line breaking itself: only the full stop overflows, so the character before it is carried along.
  assert.deepEqual(wrappedLines('一二三四五。', 10, 52), ['一二三四', '五。'], 'a closing mark never starts a line');
  assert.deepEqual(wrappedLines('一二三四五。', 10, 60), ['一二三四五。'], 'what fits is not broken');
  assert.deepEqual(wrappedLines('一二三四五。\n六七八。', 10, 52), ['一二三四', '五。', '六七八。'], 'paragraph by paragraph');
  // The words of an end, a line break inside an amount, and a closing mark the engine leaves at the start of a line.
  assert.deepEqual(['置', '65', '两 160', '45人', '1,652', '第5', '7048'].map(wordCount), [1, 1, 2, 2, 1, 2, 1], 'an amount is one word; a digit run and the character beside it are two');
  assert.deepEqual([faultsOf(['一二三四五六七八九', '7048。'], 23), faultsOf(['一二三四五六七八九', '第5'], 20),
    faultsOf(['一二三四五六七八九银两来源不足', '：库存0、可采0，缺2500；'], 20),
    faultsOf(['缴获：粮食 1,000 · 木材 2,000 · 石料 3,000 · 铁锭 4,000 · 银两 5,', '000 · 铁锭 6,000'], 24)],
  [['ends with “7048。”'], ['ends with “第5”'], ['a line starts with “：库存0、可采0，缺2500；”'], ['broken between “缴获：粮食 1,000 · 木材 2,000 · 石料 3,000 · 铁锭 4,000 · 银两 5,” and “000 · 铁锭 6,000”']],
  'each rule by itself: an amount of four digits alone on the last line, two words under two em, a colon at the start of a line, an amount broken at its separator');
  assert.deepEqual([lineWidth(withoutClosing('7048。'), 23) >= 2 * 23 - 0.01, Math.round(lineWidth('第5', 20) * 100) / 100, wordCount('第5'), wordCount(withoutClosing('7048。'))],
  [true, 31.1, 2, 1], 'the first passes by width and fails by words, the second the other way about');
  assert.deepEqual(wrappedLines('一二三四五6', 10, 52), ['一二三四五', '6'], 'a run of digits is one word: it goes to the next line whole, and alone');
  assert.deepEqual(wrappedLines('粮食 1,652 · 木材 2,000', 10, 50), ['粮食 1,652 ', '· 木材 2,', '000'], 'the engine takes a run of digits for one word and the separator for another');
  assert.deepEqual(wrappedLines('一二三四五；六七八。', 10, 52), ['一二三四五', '；六七八。'], 'and carries “。” down to a line, but no “；”: a line may begin with it');
  assert.deepEqual([faultsOf(['一二三四', '五。'], 10), faultsOf(['一二三四五', '；六七八。'], 10), faultsOf(['粮食 1,652 ', '· 木材 2,', '000'], 10)],
    [['ends with “五。”'], ['a line starts with “；六七八。”'], ['ends with “000”', 'broken between “· 木材 2,” and “000”']], 'what the rule finds, and finds nothing of a paragraph that holds');
  assert.deepEqual([faultsOf(['一二三四五'], 10), faultsOf(['一二三四', '五。六七八。'], 10), faultsOf(['一二三四五，', '六七八。'], 10)], [[], [], []], 'a line of one, a full stop carried down, a comma that ends a line');
  assert.deepEqual(wrappedLines('服务器暂时无法创建联机身份，请稍后重连；不要清除原浏览器数据，本地练习不会受影响。', 26, 508).slice(1), ['；不要清除原浏览器数据，本地练习不会受', '影响。'],
    'and the reminder of a server that cannot create an identity began its second line with the semicolon, as the 046 build showed');
  // The size the engine draws at, as measured on the 045 build (in Arial; the sentences are the same in both fonts).
  const unified = '四十二地已统一，经济状态已冻结；请到档案页查看成果与出征配置。';
  const described = '每级提高每日收粮24；只提速，不增加有限收获额度。';
  for (const [, font] of FONTS) {
    assert.deepEqual([drawnSize(unified, 684, 114, 22, 28, font), drawnSize(unified, 684, 28, 22, 28, font)], [23, 22], 'a box with lines to spare is drawn one larger, a box of one line is not');
    assert.deepEqual([drawnSize(described, 684, 56, 22, 28, font), drawnSize(described, 684, 56, 23, 28, font)], [23, 24], '22 became 23 and 23 became 24 in a box of two lines');
    assert.deepEqual([drawnSize(described, 684, 112, 25, 35, font), drawnSize(described, 684, 28, 25, 28, font)], [26, 25], '25 became 26 in a box of four lines and stayed 25 in one');
    assert.deepEqual(wrappedLines(unified, 22, 684, font), [unified], 'at the written size the sentence is one line');
    assert.deepEqual(wrappedLines(unified, 23, 684, font), ['四十二地已统一，经济状态已冻结；请到档案页查看成果与出征配', '置。'], 'at the drawn size it is not');
  }
  // What a font makes of a line: behind three digits, the dot between two spaces is a third of an em in
  // Arial and a whole one in Noto Sans SC, the font the game is played in.
  assert.deepEqual(FONTS.map(([, font]) => wrappedLines('999秒 · A1补给中断，战力下降；30秒起损耗。', 29, 620, font).length), [2, 1], 'a line that fits in Arial does not in Noto Sans SC');
  assert.equal(lineWidth('·', 29, FONTS[0][1]), 29); assert.equal(lineWidth('·', 29, FONTS[1][1]), 29 * 0.333);
  const stranded = [];
  for (const [name, view] of textScreens()) for (const box of view.texts) {
    const value = String(box.value ?? '');
    if (!value.trim()) continue;
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(value, box.w, box.h, box.size, box.lineHeight, widths);
      for (const paragraph of value.split('\n')) {
        for (const fault of faultsOf(wrappedLines(paragraph, size, box.w, widths), size, widths))
          stranded.push(`${name}: “${paragraph}” at ${box.size}→${size} in ${box.w}x${box.h} (in ${reading(read)}) ${fault}`);
      }
    }
  }
  assert.deepEqual(stranded, []);
  // What became of the ones that did, in the boxes they are drawn in, in the font the game is played in.
  const lastOf = (box, font = FONTS[0][1]) => { const size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, font); return wrappedLines(box.value, size, box.w, font).at(-1); };
  const screens = [...textScreens()];
  const records = screens.find(([name]) => name === 'chronicle records')[1].texts.find(box => box.value.includes('入列；驻军无日耗'));
  assert.equal(lastOf(records), records.value, 'the chronicle’s note of a recruitment is one line');
  assert.deepEqual(screens.find(([name]) => name === 'instructions')[1].texts.filter(box => box.value === '不必急着出征。让田里有粮，营中有兵，再争万里山河。').map(box => lastOf(box)), ['不必急着出征。让田里有粮，营中有兵，再争万里山河。'], 'the instructions at the start are one line');
  const help = (page, index) => screens.find(([name]) => name === `network battle help ${page + 1}`)[1].texts.filter(box => box.layer === 'Overlay' && box.size === 38 && box.w === 620 && box.h === 280)[index];
  assert.deepEqual([lastOf(help(1, 0)), lastOf(help(2, 1)), lastOf(help(1, 1))], ['已解锁兵种和足额物资。', '战损只影响远征副本，不扣原档。', '铁储量有限。灰色地点未侦察。'], 'three pages of the battlefield rules end with a whole phrase');
  // The third page begins "点「编队 / 补兵」：": Noto Sans SC sets 」 at half width before ：, so one character more
  // stays on each of its lines; Arial's Chinese sets both whole. The engine broke them so on the 045 build.
  assert.equal(lastOf(help(1, 0), FONTS[1][1]), '地、已解锁兵种和足额物资。', 'in Arial');
  assert.deepEqual(FONTS.map(([, font]) => ['」。', '。」', '」汉', '，。', '\u201c\u201c', '\u201c汉', '\u2014\u2014'].map(pair => Math.round(lineWidth(pair, 10, font) * 100) / 100)), [[15, 15, 20, 15, 15, 20, 16.76], [20, 20, 20, 20, 6.66, 13.33, 20]], 'Noto Sans SC sets the first of two such signs at half width and sets two em dashes a little over one and a half; Arial sets the signs of its Chinese whole');
  // Where a reading names no font, the text is read in the font the game is played in: the first line of that page
  // fits 620 at 39 in Noto Sans SC and does not in Arial.
  const first = '点「编队 / 补兵」：每方最多3队。可';
  const measures = font => [Math.round(lineWidth(first, 39, font) * 10) / 10, renderedSize(first, 620, 54, 38, 54, font), drawnSize(first, 620, 108, 38, 54, font)];
  assert.deepEqual(FONTS.map(([, font]) => measures(font)), [[619.9, 38, 39], [639.2, 37, 38]], 'the line is 619.9 wide in Noto Sans SC and 639.2 in Arial');
  assert.deepEqual(measures(), [619.9, 38, 39], 'no font named: read in the font the game is played in');
  assert.equal(wrappedLines(help(1, 0).value, 39, 620).at(-1), '已解锁兵种和足额物资。', 'and broken as that font breaks it');
  for (const read of READINGS) {
    const [, widths] = read;
    assert.deepEqual([help(1, 0), help(2, 1), help(1, 1)].map(box => drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths)), [39, 39, 39], `drawn one above their written size (in ${reading(read)})`);
  }
  // The capital's description (assets/Rules.ts), in the header of a region: two lines at 20 in 266, where "城防提高10%"
  // left the second a sixth of an em under the width of the box.
  const capital = name => screens.find(([screen]) => screen === name)[1].texts.find(box => box.value.startsWith('玄京重防：'));
  for (const name of ['world before the capital', 'world distant capital', 'world when unified']) {
    assert.equal(capital(name).value, '玄京重防：银税征收更快，城防增10%；须占全部42点。');
    for (const read of READINGS) {
      const [, widths] = read, box = capital(name), size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
      const lines = wrappedLines(box.value, size, box.w, widths);
      assert.deepEqual([size, lines.length, withoutClosing(lines.at(-1))], [20, 2, '防增10%；须占全部42点'], `${name} (in ${reading(read)})`);
      assert.ok(lineWidth(lines[1], size, widths) <= box.w - size, `${name}: the second line has an em to spare (in ${reading(read)})`);
    }
  }
  const wasCapital = '玄京重防：银税征收更快，城防提高10%；须占全部42点。';
  assert.ok(266 - lineWidth(wrappedLines(wasCapital, 20, 266)[1], 20) < 4, 'as it was, the second line ran within a fifth of an em of the width of the box');
  assert.deepEqual(wrappedLines(wasCapital, 20, 266, scaled(FONTS[0][1], 1.06)), ['玄京重防：银税征收更快，城', '防提高10%；须占全部42', '点。'], 'and left “点。” alone as soon as its Latin part was six percent wider');
  const note = screens.find(([name]) => name === 'home when unified')[1].texts.find(box => box.layer === 'Page' && box.y === 1190 && box.h === 114);
  assert.equal(note.value, '四十二地已统一，经济已冻结；请到档案页查看成果与出征配置。');
  assert.equal(lastOf(note), note.value, 'what the home card says of a unified land is one line');
  // Every sentence the page writes in a notice of its own is drawn among the long notices: the scenarios read
  // them from the page's source, so that no copy of a sentence could differ from the page's.
  const pageSource = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const own = [...pageSource.matchAll(/this\.notice\(([^;]*?)\);/g)].flatMap(([, argument]) => [...argument.matchAll(/'([^']*)'/g)].map(([, text]) => text));
  assert.equal(own.length, 5, 'the page writes five sentences of its own into a notice');
  const drawn = screens.filter(([name]) => name === 'world long notice').map(([, view]) => view.texts.find(box => box.layer === 'Notice'));
  assert.deepEqual(own.filter(text => !drawn.some(box => box.value === text)), [], 'each of them is drawn');
  assert.ok(drawn.some(box => box.value === '已连接本机权威服务器；这是独立成长战役，本地档案不兑换。'), 'among them the notice of a first connection');
  assert.equal(wrappedLines('已连接本机权威服务器；这是独立成长战役，本地档案不上传兑换。', 23, 684).at(-1), '换。', 'as it was, it ended with one character');
  // Every sentence the network reminder can show — the page's own and the network client's — is drawn in the
  // band as the page draws it: beside the retry, 25 written and 26 drawn, three lines at the most.
  const reminders = screens.filter(([name]) => name.startsWith('network reminder ')).map(([, view]) => view.texts.find(box => box.layer === 'NetworkError'));
  assert.equal(reminders.length, 31, 'thirty-one sentences: six of the page, twenty-five of the network client');
  const reminded = online(snapshots.firstRegion, { tab: 'home', netError: MESSAGES.netError });
  const band = reminded.texts.find(box => box.layer === 'NetworkError');
  assert.equal(band.w, 508); assert.equal(band.size, 25); assert.equal(band.lineHeight, 35);
  const retry = reminded.controls.get('network-retry');
  assert.ok(band.x + band.w <= retry.x && retry.x + retry.w <= 760, `the reminder ends at ${band.x + band.w}, the retry runs from ${retry.x} to ${retry.x + retry.w}`);
  assert.deepEqual([retry.x, retry.w], [556, 184]);
  for (const box of [...reminders, band]) for (const read of READINGS) {
    const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths), lines = wrappedLines(box.value, size, box.w, widths);
    assert.ok(size >= 25, `${box.value}: shrunk to ${size} (in ${reading(read)})`);
    assert.ok(lines.length <= 3, `${box.value}: ${lines.length} lines in the band (in ${reading(read)})`);
  }
  assert.equal(lastOf(band), band.value, 'the longest reminder is one line');
  for (const [was, width] of [['上一条指令结果未知，请重试原指令确认。', 492], ['服务器状态格式不兼容，请勿继续发出指令。', 508],
                              ['浏览器无法安全创建联机身份，请使用支持 Web Locks 的现代浏览器；本地练习不受影响。', 508],
                              ['服务器暂时无法创建联机身份，请稍后重连；不要清除原浏览器数据，本地练习不受影响。', 508], ['同步失败，请检查连接；共享战场不会暂停。', 508]])
    assert.ok(lineWidth(wrappedLines(was, 26, width).at(-1).replace(/[!,.:;'}\]%\?>、‘“》？。，！]+$/, ''), 26) < 52 - 0.01, `${was}: as it was, it ended with one character`);
});

test('every region’s description keeps two lines in the box of the map', () => {
  // The six descriptions (assets/Rules.ts) are drawn in the header of the map, 266 wide and 86 high, written at
  // 20: two lines at 21 where they fit so, at 20 otherwise. To 046 no scenario drew the map of the third, the
  // fourth or the fifth region, and the fourth's description did not hold: three lines at 20, the last “15%。”,
  // as the 046 build showed once a campaign of the game's own reached that region (run 278): the rule of 046
  // would have read “15%。” — one word, and under two em once its closing marks are gone — had a scenario
  // drawn that map.
  const screens = [...textScreens()];
  const maps = ['world first target', 'world after first region', 'world third region', 'world fourth region', 'world fifth region', 'world before the capital'];
  for (const [region, name] of maps.entries()) {
    const box = screens.find(([screen]) => screen === name)[1].texts.find(box => box.layer === 'Page' && box.x === 44 && box.y === 550);
    assert.ok(box, `${name}: the description of the region is drawn in the box of the map`);
    assert.equal(box.value, rules.REGIONS[region].description, `${name}: the description of ${rules.REGIONS[region].name}`);
    assert.deepEqual([box.w, box.h, box.size], [266, 86, 20], `${name}: the box of the map`);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
      const lines = wrappedLines(box.value, size, box.w, widths);
      assert.deepEqual([size, lines.length], [region < 2 ? 21 : 20, 2], `${name}: two lines (in ${reading(read)})`);
      assert.deepEqual(faultsOf(lines, size, widths), [], `${name} (in ${reading(read)})`);
      if (region === 3) assert.ok(lineWidth(lines[1], size, widths) <= box.w - size, `${name}: the second line has an em to spare (in ${reading(read)})`);
    }
  }
  // As it was, in the font the game is played in.
  const wasFourth = '苍山重关：石铁采集更快；骑兵减弱20%，器械攻坚提高15%。';
  assert.deepEqual(wrappedLines(wasFourth, 20, 266), ['苍山重关：石铁采集更快；骑', '兵减弱20%，器械攻坚提高', '15%。'], 'the fourth region’s description took three lines, the last “15%。”');
  assert.deepEqual(faultsOf(wrappedLines(wasFourth, 20, 266), 20), ['ends with “15%。”'], 'and the rule reads it');
  assert.deepEqual([drawnSize(wasFourth, 266, 86, 20, 28), Math.round(lineWidth(withoutClosing('15%。'), 20) * 100) / 100, wordCount(withoutClosing('15%。'))], [20, 22.2, 1],
    'drawn at 20; “15%。” is one word, and under two em once its closing marks are gone');
});

test('the loot of a won battle keeps every amount with its resource on two lines, whatever the amounts', () => {
  // The report of a won battle (and of a unified land) lists the loot on two lines cut after a separator, as the
  // army cards list what five soldiers cost. To 046 it was one paragraph. It held with the amounts of the states
  // the scenarios drew — five of two digits, or four of four — and not with those of a campaign of the game's own:
  // with three digits an amount the list was wider than its box, and the engine left the last amount alone on the
  // second line (“… 铁锭 10 · 银两” / “65”) or cut the name of its resource (“… 铁锭 100 · 银” / “两 160”), as runs
  // 275 and 278 read on the 046 build. Here the reports of two states the route reaches, drawn by the page and
  // as the scenarios draw them, and reports the page draws of every magnitude: one to five resources, one to
  // eight digits an amount. The state of the fourth region is the one after its first capture.
  const screens = [...textScreens()];
  assert.deepEqual([snapshots.fourthRegion.lastBattle.siteId, Object.keys(snapshots.fourthRegion.owned).filter(id => id.startsWith('r4-'))],
    ['r4-bandit', ['r4-bandit']], 'taken after the first capture of the fourth region, before any other of its sites');
  const items = reward => rules.RESOURCE_KEYS.filter(key => reward[key]).map(key => `${RESOURCE_NAMES[key]} ${reward[key].toLocaleString('en-US')}`);
  const lootBox = (state, reward = state.lastBattle.reward) => {
    const draft = clone(state); draft.lastBattle = { ...draft.lastBattle, won: true, reward };
    const box = screen(draft, { modal: 'result' }).texts.find(box => box.layer === 'Overlay' && box.value.startsWith('缴获：'));
    assert.ok(box, 'the loot is drawn in the report');
    return box;
  };
  for (const [name, state] of [['won report', snapshots.firstRegion], ['report of the fourth region', snapshots.fourthRegion]]) {
    const box = lootBox(state), list = items(state.lastBattle.reward), half = Math.ceil(list.length / 2);
    assert.equal(list.length, 5, `${name}: the loot lists five resources`);
    assert.ok(list.filter(item => / \d{3}$/.test(item)).length >= 3, `${name}: and three amounts of three digits at least (${list.join(', ')})`);
    assert.deepEqual(box.value.split('\n'), [`缴获：${list.slice(0, half).join(' · ')}`, list.slice(half).join(' · ')], `${name}: two lines cut after a separator`);
    assert.equal(screens.find(([screen]) => screen === name)[1].texts.find(box => box.layer === 'Overlay' && box.value.startsWith('缴获：'))?.value, box.value,
      `${name}: the scenario draws the same two lines`);
    // The same list as one paragraph, in the box, in the font the game is played in: the second line held no whole item.
    const was = wrappedLines(`缴获：${list.join(' · ')}`, 24, 620);
    assert.equal(was.length, 2, `${name}: as one paragraph the list took two lines`);
    assert.ok(!list.some(item => was[1].endsWith(item)), `${name}: and the second line held no whole item (“${was[1]}”)`);
  }
  // The hook that hands the harness the state of the fourth region (test/campaign-helper.mjs) is called after each
  // of the route's attacks is won, with the state and the site.
  let taken = 0;
  completeCampaign({ route: 'siege', after: (state, site) => { taken++; assert.equal(state.lastBattle.siteId, site.id, 'the report is of the site just taken'); } });
  assert.equal(taken, 42, 'called after each of the 42 attacks of the route');
  for (let count = 1; count <= 5; count++) for (let digits = 1; digits <= 8; digits++) {
    const reward = Object.fromEntries(rules.RESOURCE_KEYS.slice(0, count).map((key, i) => [key, 10 ** digits - 1 - i]));
    const box = lootBox(snapshots.firstRegion, reward), list = items(reward), half = Math.ceil(count / 2), lines = box.value.split('\n');
    const amounts = `${count} ${count === 1 ? 'resource' : 'resources'} of ${digits} digit${digits === 1 ? '' : 's'}`;
    assert.deepEqual(lines, count > 1 ? [`缴获：${list.slice(0, half).join(' · ')}`, list.slice(half).join(' · ')] : [`缴获：${list[0]}`], `${amounts}: cut after a separator`);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
      assert.deepEqual(lines.map(line => wrappedLines(line, size, box.w, widths)), lines.map(line => [line]), `${amounts}: each line whole (in ${reading(read)})`);
      if (digits <= 6) assert.equal(size, 24, `${amounts}: drawn one above the written size (in ${reading(read)})`);
      else assert.ok(size >= (digits === 7 ? 23 : 21), `${amounts}: no campaign reaches such amounts, and the box draws them at ${size} (in ${reading(read)})`);
    }
  }
  // As it was, in the font the game is played in: the report of run 275, and the list of a scenario, which held.
  assert.deepEqual(wrappedLines('缴获：粮食 120 · 木材 100 · 石料 130 · 铁锭 100 · 银两 160', 24, 620), ['缴获：粮食 120 · 木材 100 · 石料 130 · 铁锭 100 · 银', '两 160'],
    'as one paragraph the engine cut the name of the resource');
  assert.deepEqual(wrappedLines('缴获：粮食 90 · 木材 60 · 石料 15 · 铁锭 7 · 银两 75', 24, 620), ['缴获：粮食 90 · 木材 60 · 石料 15 · 铁锭 7 · 银两 75'],
    'and the list of the first state the route reaches was one line, which is why no scenario saw it');
});

test('the note of the home card keeps every reason whole at the magnitudes a campaign reaches', () => {
  // Why the build button is grey is said below it, in four lines at full size. Read for every building the route
  // can still raise, in each state it reaches, with the stock as it is, spent, and spent with every reserve
  // collected: nothing shrunk, no word alone on a line's end, no amount broken, no line begun with a closing mark.
  // To 046 three resources short were one paragraph, and with the stock spent it ended with the last reserve
  // alone (“… 现有0，可采” / “7048。”, and “16000。” on the first day), as the rule that counts words found.
  const shapes = new Set();
  for (const [label, base] of Object.entries(snapshots)) for (const [stock, spent] of [['as it is', ''], ['stock spent', 'stock'], ['reserves spent', 'all']]) {
    const state = clone(base);
    for (const key of rules.RESOURCE_KEYS) {
      if (spent) state.resources[key] = 0;
      if (spent === 'all') for (const source of Object.values(state.ledger.sources)) source.remaining[key] = 0;
    }
    for (const building of rules.BUILDINGS) {
      if (state.construction || state.buildings[building.id] >= building.maxLevel) continue;
      const box = screen(state, { selected: building.id }).texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 1190);
      if (!box.value.includes('不足')) continue;
      shapes.add(box.value.replace(/\d+/g, '#'));
      const how = `${label}, ${stock}, ${building.id}`;
      for (const read of READINGS) {
        const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
        assert.ok(size >= box.size, `${how}: drawn at ${size}, under its ${box.size} (in ${reading(read)})`);
        assert.deepEqual(box.value.split('\n').flatMap(paragraph => faultsOf(wrappedLines(paragraph, size, box.w, widths), size, widths)), [], `${how} (in ${reading(read)})`);
      }
    }
  }
  assert.ok(shapes.size >= 12, `${shapes.size} shapes of note were read`);
  assert.ok(shapes.has('木材库存不足：需#，现有#，可采#；\n石料库存不足：需#，现有#，可采#；\n银两库存不足：需#，现有#，可采#。'), 'three resources short: a paragraph a resource');
  assert.ok([...shapes].some(shape => (shape.match(/来源不足/g) ?? []).length === 4 && !/[；：]/.test(shape)), 'four resources short even with the reserves: one paragraph closed with full stops');
  assert.ok([...shapes].some(shape => /^需要议事厅#级。\n/.test(shape)), 'a reason before the shortages has a line of its own');
  assert.ok(shapes.has('需要议事厅#级。\n木材库存不足：需#，现有#，可采#；\n石料库存不足：需#，现有#，可采#；\n铁锭库存不足：需#，现有#，可采#。'), 'a reason and three resources: four lines');
  // Under work in progress the crew is named beside the title, and the note keeps its lines for the shortage alone.
  const under = screen(campaignStates.buildingShort, { selected: 'archery' }).texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 1190);
  assert.equal(under.value.split('\n').length, 4, 'four resources short under work in progress: four lines, a paragraph a resource');
  assert.equal(under.value.startsWith('需要'), false, 'and the reason of the crew is not one of them');
});

test('each policy is described in two lines, a sentence each, none begun with a semicolon', () => {
  // The description under the two buttons of the policy dialog, 620 wide and 120 high, written at 27: a paragraph
  // a sentence, cut at the description's semicolon. As one paragraph the civil policy's first line ran a third of
  // an em past the box in Noto Sans SC, and its second began with the semicolon, on the 046 build. Its first
  // sentence is shorter as well: with the cut and the old words the semicolon stood alone on a line.
  const screens = [...textScreens()];
  for (const [name, policy] of [['policy open', 'civil'], ['policy military', 'military']]) {
    const box = screens.find(([screen]) => screen === name)[1].texts.find(box => box.layer === 'Overlay' && box.value.startsWith(policy === 'civil' ? '民生：' : '军备：'));
    assert.ok(box, `${name}: the description of the policy is drawn`);
    assert.deepEqual(box.value.split('\n'), rules.policyDescription(policy).replace('；', '；\n').split('\n'), `${name}: the rule's description, a paragraph a sentence`);
    assert.deepEqual([box.w, box.h, box.size], [620, 120, 27], `${name}: the box of the dialog`);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
      const lines = box.value.split('\n').flatMap(paragraph => wrappedLines(paragraph, size, box.w, widths));
      assert.deepEqual([size, lines.length], [28, 2], `${name}: two lines at 28 (in ${reading(read)})`);
      assert.deepEqual(faultsOf(lines, size, widths), [], `${name} (in ${reading(read)})`);
    }
  }
  // As it was, in the font the game is played in.
  const was = '民生：本州粮税收集速度+50%，其他采集+25%；青岚政策亦影响家园。不增加储量或仓容。';
  assert.deepEqual(wrappedLines(was, 28, 620), ['民生：本州粮税收集速度+50%，其他采集+25%', '；青岚政策亦影响家园。不增加储量或仓容。'], 'the second line began with the semicolon');
  assert.deepEqual(wrappedLines(was.replace('；', '；\n'), 28, 620).length, 3, 'and with the cut alone the semicolon stood alone on the second line');
});

test('the latest event fits the lines that show it, whatever the clock says', () => {
  // Every sentence the rules write into a match's events, each at its longest and behind a seconds count of
  // three digits ("999秒 · "): the line of the orders panel and the one line under the map, at the size the
  // engine draws them (29), in every reading. When a sentence is added or changed in assets/Battle.ts, the
  // list here and its fragments are to follow.
  const source = readFileSync(new URL('../assets/Battle.ts', import.meta.url), 'utf8');
  assert.equal((source.match(/\bmessage = /g) ?? []).length, 5, 'five orders tell in a sentence what they did');
  assert.equal((source.match(/\b(?:localEvent|event)\(/g) ?? []).length, 10, 'two functions write the events: their definitions and eight calls');
  const far = BATTLE_NODES.map(node => node.name).sort((a, b) => b.length - a.length)[0];
  assert.equal(far.length, 4, 'no place has a longer name');
  const LONGEST = ['A1补给中断，战力降；30秒起损耗。', '西前营招募5攻城车，编为A3。', `A1撤回${far}。`, `A1前往${far}。`, 'A1拆分出A3。', 'A1并入A3。', `A1抵达${far}。`, 'A1已全军覆没。', `我方占领${far}。`, `西芦苇渡—${far}交锋。`, '战斗结束：我方落败。'].map(text => `999秒 · ${text}`);
  for (const fragment of ['补给中断，战力降；30秒起损耗。', '招募${order.count}${unit.name}，编为${squadLabel(slot)}。', '撤回${destination.name}。', '前往${destination.name}。', '拆分出${squadLabel(slot)}。', '并入${squadLabel(target.id)}。', '抵达${nodeDefinition(squad.nodeId)!.name}。', '已全军覆没。', '占领${node.name}。', '交锋。', '战斗结束：'])
    assert.ok(source.includes(fragment), `the rules still write “${fragment}”`);
  const { match } = onlineScreens();
  const latest = text => match({ battle: { ...match('a').battle, events: [text] } });
  for (const text of LONGEST) {
    // The line of the orders panel (its size, at most the two lines it shows, and two characters at least on
    // the second) and the one line under the map (716 wide, 24 written: drawn at 25, one line, never shrunk).
    const panel = online(snapshots.won, { tab: 'network', room: latest(text), selectedSquad: 'a1', battleNode: 'center', modal: 'battle-orders' });
    const line = panel.texts.find(box => box.layer === 'Overlay' && box.x === 80 && box.size === 28 && box.w === 620 && box.h === 120);
    assert.equal(line.value, text);
    const field = online(snapshots.won, { tab: 'network', room: latest(text), selectedSquad: 'a1', battleNode: 'center' });
    const under = field.texts.find(box => box.layer === 'Page' && box.x === 32 && box.y === 1374);
    assert.equal(under.value, text);
    assert.deepEqual([under.w, under.h, under.size], [716, 48, 24]);
    for (const read of READINGS) {
      const [, widths] = read;
      const size = drawnSize(text, line.w, line.h, line.size, line.lineHeight, widths), lines = wrappedLines(text, size, line.w, widths);
      assert.equal(size, 29, `${text}: not drawn at 29 in the panel (in ${reading(read)})`);
      assert.ok(lines.length <= 2, `${text}: ${lines.length} lines in the panel (in ${reading(read)})`);
      assert.ok(lineWidth(withoutClosing(lines.at(-1)), size, widths) >= size * 2 - 0.01, `${text}: the panel's line ends with “${lines.at(-1)}” (in ${reading(read)})`);
      assert.equal(drawnSize(text, under.w, under.h, under.size, under.lineHeight, widths), 25, `${text}: shrunk under the map (in ${reading(read)})`);
      assert.deepEqual(wrappedLines(text, 25, under.w, widths), [text], `${text}: one line under the map (in ${reading(read)})`);
    }
  }
  // The sentence as it was, in 045 ("…战力下降；30秒后开始损耗。"): in Arial it ended the panel's line
  // with "耗。", as the 045 build showed; in Noto Sans SC, the font the game is played in, with "损耗。".
  // One word less ("30秒起损耗") was enough in Arial and left "耗。" in Noto Sans SC: the dot is a whole em
  // there, and the line ran a hundredth of an em over the width of the panel. "战力降" makes it a line again.
  const was = '999秒 · A1补给中断，战力下降；30秒后开始损耗。', [noto, arial] = FONTS.map(([, font]) => font);
  assert.deepEqual(wrappedLines(was, 28, 620, arial), ['999秒 · A1补给中断，战力下降；30秒后开始损', '耗。']);
  assert.deepEqual(wrappedLines(was, 29, 620, arial), ['999秒 · A1补给中断，战力下降；30秒后开始损', '耗。'], 'at the drawn size too');
  assert.deepEqual(wrappedLines(was, 29, 620, noto), ['999秒 · A1补给中断，战力下降；30秒后开始', '损耗。'], 'in Noto Sans SC');
  assert.deepEqual(wrappedLines('999秒 · A1补给中断，战力下降；30秒起损耗。', 29, 620, noto), ['999秒 · A1补给中断，战力下降；30秒起损', '耗。'], 'one word less was not enough there');
  assert.deepEqual(wrappedLines('999秒 · A1补给中断，战力下降；30秒起损耗。', 29, 620, arial), ['999秒 · A1补给中断，战力下降；30秒起损耗。'], 'though it was in Arial');
});

test('every message the rules hand back in a campaign fits the notice that shows it', () => {
  // The messages of the campaign the screen fixtures come from (screen-harness.mjs), the longest of each shape.
  // The reports of battles are left out: the page shows a battle in its own panel, and the notice it also
  // writes is gone before that panel closes. A notice is two lines, 684 wide and 23 written: what fits one
  // line is drawn at 24, the rest at 23.
  const notices = campaignMessages.filter(message => !/^(攻克|未能攻克)/.test(message));
  assert.ok(notices.length >= 10, `${notices.length} messages`);
  assert.ok(notices.some(message => message.includes('入列；驻军无日耗')) && notices.some(message => message.includes('级开工，需')), 'among them a recruitment and a building started');
  for (const message of notices) for (const read of READINGS) {
    const [, widths] = read, size = drawnSize(message, 684, 56, 23, 28, widths), lines = wrappedLines(message, size, 684, widths);
    assert.ok(size >= 23, `${message}: shrunk to ${size} (in ${reading(read)})`);
    assert.ok(lines.length <= 2 && lineWidth(withoutClosing(lines.at(-1)), size, widths) >= size * 2 - 0.01, `${message}: ${lines.length} lines, the last “${lines.at(-1)}” (in ${reading(read)})`);
    assert.deepEqual(faultsOf(lines, size, widths), [], `${message} (in ${reading(read)})`);
  }
  // The message of a policy carries the description after the region's name. The engine does not carry a
  // semicolon down, so the first line is made to end with it, and the second to begin with a word. The route's
  // campaign takes the civil policy alone. The military message is had from the rules at the moment the route has
  // taken its first city and has not chosen yet, on a copy of the state, which the campaign never sees.
  const civil = notices.filter(message => message.includes('民生政策。'));
  assert.ok(civil.length >= 1 && notices.every(message => !message.includes('军备政策。')), 'the route takes the civil policy alone');
  let chosen = null;
  completeCampaign({ route: 'siege', after: (state, site) => { if (site.id === 'r1-city') chosen = rules.choosePolicy(clone(state), 0, 'military'); } });
  assert.equal(chosen?.ok, true, chosen?.message);
  assert.match(chosen.message, /^青岚州施行军备政策。军备：/, 'the message of the rules, as the page shows it');
  for (const message of [...civil, chosen.message]) for (const read of READINGS) {
    const [, widths] = read;
    assert.ok(wrappedLines(message, 23, 684, widths)[0].endsWith('；'), `${message}: the first line ends with the semicolon (in ${reading(read)})`);
  }
  // As it was. The civil policy as this version first worded it, read on the engine of the first 047 build: the
  // first line ended right before the semicolon. The military policy as it was to 046: the semicolon stayed on the
  // first line in the font of the machine, by 2.8 pixels, and did not with the Latin part five percent wider.
  const was = '青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%；青岚政策亦影响家园。不增加储量或仓容。';
  assert.deepEqual(wrappedLines(was, 23, 684), ['青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%', '；青岚政策亦影响家园。不增加储量或仓容。'],
    'as 047 first worded it, the second line began with the semicolon');
  assert.deepEqual(faultsOf(wrappedLines(was, 23, 684), 23), ['a line starts with “；青岚政策亦影响家园。不增加储量或仓容。”'], 'and the rule reads it');
  const noto = FONTS.find(([font]) => font === 'Noto Sans SC')[1];
  const wasMilitary = '青岚州施行军备政策。军备：全军基础战力+4%，六州最多+24%；不发放物资，不增加军额或仓容。';
  assert.deepEqual([1, 0.95, 1.05].map(by => faultsOf(wrappedLines(wasMilitary, 23, 684, scaled(noto, by)), 23, scaled(noto, by))),
    [[], [], ['a line starts with “；不发放物资，不增加军额或仓容。”']],
    'the military policy as it was to 046: held in the font of the machine, lost with its Latin part five percent wider');
});

test('the ledger’s summary keeps every amount whole on two lines', () => {
  // Five amounts with thousands separators under the ledger's table, in a box of two lines. Left to the
  // engine, the amounts moved the break wherever they fell: with those of the fixture the last one stood
  // alone on the second line, by six tenths of a pixel; with an amount of four digits at the head the line
  // broke inside the last amount ("…银两 7," / "048"), in both fonts. The engine takes a run of digits for
  // one word and the separator for another, so a line may always break after a separator. The page now
  // writes three amounts on the first line and two on the second, each a line by itself.
  const screens = [...textScreens()];
  const summary = view => view.texts.find(box => box.layer === 'Overlay' && box.x === 80 && box.w === 620 && box.h === 75 && box.size === 23);
  const ledgers = screens.filter(([name]) => name.startsWith('ledger '));
  assert.equal(ledgers.length, 2, 'the ledger of the home and of one region are among the screens');
  for (const [name, view] of ledgers) {
    const box = summary(view), lines = box.value.split('\n');
    assert.equal(lines.length, 2, `${name}: two lines`);
    assert.deepEqual(lines.map(line => line.split(' / ').length), [3, 2], `${name}: three amounts, then two`);
    assert.match(lines.join(' / '), /^(粮食|木材|石料|铁锭|银两) \d{1,3}(,\d{3})*( \/ (粮食|木材|石料|铁锭|银两) \d{1,3}(,\d{3})*){4}$/, `${name}: “${box.value}”`);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
      assert.equal(size, 24, `${name}: not drawn at 24 (in ${reading(read)})`);
      for (const line of lines) {
        assert.deepEqual(wrappedLines(line, size, box.w, widths), [line], `${name}: “${line}” is broken (in ${reading(read)})`);
        assert.ok(lineWidth(line, size, widths) <= box.w, `${name}: “${line}” is wider than the box (in ${reading(read)})`);
      }
    }
  }
  // As it was, one paragraph: with the amounts of the fixture the last one stood alone; with an amount of
  // four digits at the head, the line broke inside the last one.
  for (const [, font] of FONTS) {
    assert.deepEqual(wrappedLines('粮食 15,774 / 木材 6,056 / 石料 5,452 / 铁锭 4,279 / 银两 7,048', 24, 620, font), ['粮食 15,774 / 木材 6,056 / 石料 5,452 / 铁锭 4,279 / 银两 ', '7,048']);
    assert.deepEqual(wrappedLines('粮食 9,774 / 木材 6,056 / 石料 5,452 / 铁锭 4,279 / 银两 7,048', 24, 620, font), ['粮食 9,774 / 木材 6,056 / 石料 5,452 / 铁锭 4,279 / 银两 7,', '048']);
  }
  // The most the ledger can show: the whole reserve of every place in one amount, seven digits (the largest
  // reserve of one place is under a hundred and fifty thousand). Three of them leave the first line an em
  // under the box.
  for (const read of READINGS) {
    const line = ['粮食', '木材', '石料'].map(name => `${name} 1,234,567`).join(' / ');
    assert.deepEqual(wrappedLines(line, 24, 620, read[1]), [line], `three amounts of seven digits are one line (in ${reading(read)})`);
    assert.ok(lineWidth(line, 24, read[1]) <= 620 - 24, `three amounts of seven digits leave the box an em (in ${reading(read)})`);
  }
  assert.match(readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8'), /\$\{totals\.slice\(0, 3\)\.join\(' \/ '\)\}\\n\$\{totals\.slice\(3\)\.join\(' \/ '\)\}`/, 'the page writes the two lines itself');
});

test('the web page names the game, carries its icon, and changes nothing else of the engine page', () => {
  // The builder copies build-templates/web-mobile over the build output as it is, so the page
  // the players open is this file. It is the engine's own page for this project (the fixture is
  // what Creator 3.8.8 wrote for it) with a title, a description, a theme colour and an icon in
  // the head. The rest is pinned to the engine page, so a custom page can never drop a script;
  // the page states no language on purpose (it changes which font draws the Chinese text).
  const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const page = read('../web-template/web-mobile/index.html'), engine = read('fixtures/engine-web-page-3.8.8.html');
  const head = [
    '  <title>山河起业</title>',
    '  <meta name="description" content="山河起业：从一座村庄起家，经营四十二城直到统一，再带上统一档案与另一位玩家在公共战场上一决高下。">',
    '  <meta name="theme-color" content="#333333">', // the background the engine's stylesheet gives the page
    '  <link rel="icon" type="image/svg+xml" href="favicon.svg"/>',
  ].join('\n');
  assert.deepEqual(engine.match(/<title>.*<\/title>/g), ['<title>Cocos Creator | shanhe</title>'], 'the fixture is the engine page of this project');
  assert.deepEqual(engine.match(/<script[^>]*src="[^"]*"/g), ['<script src="src/polyfills.bundle.js"', '<script src="src/system.bundle.js"', '<script src="src/import-map.json"'], 'the engine page boots through three files and one inline import');
  assert.equal(page, engine.replace('  <title>Cocos Creator | shanhe</title>', head), 'the page is the engine page with its title line replaced');
  // The icon is the red seal of the game's header with the strokes of 山: the seal's red, the
  // paper's white, and four bars — a base and three uprights, the middle one taller.
  const icon = read('../web-template/web-mobile/favicon.svg');
  const script = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const palette = Object.fromEntries([...script.match(/const C = \{([^}]*)\}/)[1].matchAll(/(\w+): '(#[0-9a-f]{6})'/g)].map(match => [match[1], match[2]]));
  assert.ok(icon.includes(`<rect width="64" height="64" rx="11" fill="${palette.red}"/>`), 'the seal is drawn in the red of the header');
  assert.ok(icon.includes(`<g fill="${palette.paper}">`), 'the strokes are drawn in the paper of the header');
  const bars = [...icon.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="1"\/>/g)].map(match => match.slice(1).map(Number));
  assert.deepEqual(bars, [[14, 44, 36, 6], [16, 26, 6, 24], [29, 14, 6, 36], [42, 26, 6, 24]], 'a base and three uprights, the middle one taller');
  assert.equal((icon.match(/#[0-9a-f]{6}/gi) || []).length, 2, 'the icon uses those two colours and no other');
});

test('no module spreads or walks a Set or a Map with for…of', () => {
  // The engine's script build compiles spread and for…of as if the value were an array:
  // `[...new Set(parts)]` reaches the browser as `[].concat(new Set(parts))`. These tests
  // run the TypeScript uncompiled, so a card that passed here showed “[object Set]” in the
  // real build (034). Arrays are safe; any other iterable goes through Array.from.
  const unsafe = [
    [/\.\.\.\s*new (?:Set|Map)\b/, 'spread of a new Set or Map'],
    [/\.\.\.[\w.?!()[\]]*\.(?:keys|values|entries)\(\)/, 'spread of an iterator'],
    [/\.\.\.\s*arguments\b/, 'spread of arguments'],
    [/for\s*\(const\s+(?:\[[^\]]*\]|\w+)\s+of\s+[^;{]*?(?:new (?:Set|Map)\(|\.(?:keys|values|entries)\(\))/, 'for…of over a Set, a Map or an iterator'],
  ];
  const found = [];
  const dir = new URL('../assets/', import.meta.url);
  for (const name of readdirSync(dir).filter(name => name.endsWith('.ts')).sort()) {
    readFileSync(new URL(name, dir), 'utf8').split('\n').forEach((line, index) => {
      for (const [pattern, what] of unsafe) if (pattern.test(line)) found.push(`${name}:${index + 1} ${what}: ${line.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(found, []);
});

test('the home card says once, at full size, why an upgrade is blocked', () => {
  // The note sits below the button in a box that holds four lines at full size; work in
  // progress is named beside the title, so it never takes a line from the note.
  const note = view => view.texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 1190);
  const besideTitle = view => view.texts.find(box => box.layer === 'Page' && box.x === 352 && box.y === 944);
  const page = (state, id) => screen(state, { selected: id });
  const fits = (text, name) => { for (const [font, widths] of FONTS) assert.equal(renderedSize(text.value, text.w, text.h, text.size, text.lineHeight, widths), text.size, `${name}: the note is not shrunk (in ${font})`); };
  const mentions = (view, pattern) => view.texts.filter(box => box.layer === 'Page' && pattern.test(box.value));
  const { poor, building, stocked, drained } = campaignStates;

  let view = page(poor, 'hall');
  const build = view.controls.get('build');
  assert.equal(build.enabled, false, 'the upgrade is blocked');
  assert.equal(build.y, 1062, 'the button keeps its place whether or not it is blocked');
  let text = note(view);
  assert.ok(text, 'the note is drawn below the button');
  assert.equal(text.h, 114, 'the note box holds four lines');
  assert.equal(text.y, build.y + build.h + 8, 'the note follows the button');
  assert.ok(text.y + text.h <= 1312, 'the note stays above the feedback band');
  assert.equal(mentions(view, /库存不足|来源不足/).length, 1, 'the shortage appears once, not twice in two sizes');
  assert.equal(text.color, '#red', 'a shortage is a warning');
  assert.equal(text.size, 22);
  fits(text, 'three resources short');
  // A paragraph a resource (047): as one paragraph the note took three lines and ended with the last reserve
  // alone (“… 现有0，可采” / “7048。”), in every reading, by the rule that counts words.
  assert.deepEqual(text.value.split('\n'), ['木材库存不足：需2250，现有0，可采6056；', '石料库存不足：需1625，现有0，可采5452；', '银两库存不足：需1250，现有0，可采7048。'], 'a paragraph a resource');
  for (const [font, widths] of FONTS) {
    const size = drawnSize(text.value, text.w, text.h, text.size, text.lineHeight, widths);
    assert.deepEqual([size, ...text.value.split('\n').map(line => wrappedLines(line, size, text.w, widths).length)], [23, 1, 1, 1], `three lines, one a resource, at 23 (in ${font})`);
  }
  for (const [id, control] of view.controls) assert.equal(overlaps(text, control), false, `${id} covers the note`);
  assert.equal(besideTitle(view), undefined, 'nothing is named beside the title without work in progress');

  // The longest messages the rules produce: every resource of the dearest building short
  // even with the reserves, and the same behind a hall that is two levels too low.
  view = page(drained, 'workshop');
  text = note(view);
  assert.equal(text.value.split('未占领储备不计入，可回退检查点').length - 1, 1, 'the checkpoint hint is said once');
  assert.equal(text.value.split('来源不足').length - 1, 4, 'every short resource is still named');
  assert.equal(text.color, '#red');
  fits(text, 'four resources short even with the reserves');
  view = page(drained, 'stable');
  text = note(view);
  assert.match(text.value, /^需要议事厅3级。木材来源不足/);
  fits(text, 'a hall reason before four shortages');
  assert.equal(mentions(view, /来源不足/).length, 1);
  // More reasons than the note has lines stay one paragraph, closed with the marks the engine carries down: as it
  // was, a line of it began with “；”.
  assert.deepEqual(text.value.split('\n').map(part => part.split('。').length - 1), [5, 1], 'the hall’s reason and four shortages closed with full stops in one paragraph, the hint in another');
  assert.equal(/[；：]/.test(text.value), false, 'no semicolon or colon in it: the engine leaves those at the start of a line');

  // While the crew is busy the work is named beside the title and the note keeps its lines.
  view = page(building, 'lumber');
  assert.equal(besideTitle(view)?.value, '施工中：伐木场 · 剩余 2 日', 'work in progress is named beside the title');
  assert.equal(note(view).value, '木材库存不足：需560，现有59，可采6056。', 'the shortage of the selected building is still told');
  assert.equal(note(view).color, '#red');
  assert.equal(mentions(view, /施工队忙碌/).length, 0, 'the busy crew is not said twice');
  fits(note(view), 'work in progress and a shortage');
  view = page(stocked, 'lumber');
  assert.equal(note(view).value, '施工期间不开新工程 · 竣工后可升级伐木场');
  assert.equal(note(view).color, '#muted', 'no shortage is no warning');
  assert.equal(view.controls.get('build').enabled, false);
  assert.equal(view.controls.get('build').y, build.y);

  view = page(snapshots.start, 'farm');
  assert.equal(besideTitle(view), undefined);
  assert.equal(note(view).value, '工匠待命 · 资源充足，可开工');
  assert.equal(note(view).color, '#muted');
  assert.equal(view.controls.get('build').enabled, true);
  view = page(campaignStates.maxed, 'market');
  assert.equal(note(view).value, '四十二地已统一，经济已冻结；请到档案页查看成果与出征配置。');
  assert.equal(note(view).color, '#muted');
  fits(note(view), 'the campaign is complete');
});

test('the band of a failed save draws every message of the storage at its written size', () => {
  // The band had one line of 712 at 22, and the messages of the storage run to 74 characters: read on the 047 build,
  // the profile that cannot be read and a save the browser refused were drawn at 15. No screen had shown them —
  // the message of a failed save in a test was a sentence of the test's own, fifteen characters long. Every message
  // the storage can hand the page is read here in the band the page gives it, in six readings; a load that ended
  // unreadable leaves no archive to select, so the band of an archive page is asked about what a save fails with.
  const { atOpening, ofASave, failedWrite, met } = storageMessages();
  assert.deepEqual([atOpening.length, ofASave.length, new Set([...atOpening, ...ofASave]).size], [5, 119, 124], 'five messages of a load, 119 of a save, none shared');
  assert.equal(MESSAGES.saveError, failedWrite, 'the message of a failed save in the fixtures is what a refused write says');
  assert.deepEqual([met.atOpening.length, met.ofASave.length], [5, 10], 'the ones a player can meet');
  assert.ok(ofASave.includes('战役与统一档案未写入：本地档案或编队无效：必须为普通对象'), 'a reason of Archives comes behind the prefix Archives gives it');
  const editor = { tab: 'archives', archiveView: 'loadout', ...archived() };
  const places = [['a page', snapshots.firstRegion, { tab: 'home' }, [...atOpening, ...ofASave], FEEDBACK_TOP], ['an archive page', snapshots.won, editor, ofASave, ARCHIVE_FEEDBACK_TOP]];
  for (const [place, state, setup, messages, top] of places) for (const message of messages) {
    const view = screen(state, { ...setup, saveError: message }), box = view.texts.find(entry => entry.layer === 'SaveWarning');
    assert.deepEqual([box.value, box.size, box.w], [message, 22, 712], `${place}: the band says what the storage said`);
    const surface = feedbackSurfaces(view, message);
    assert.ok(surface.y >= top && surface.y + surface.h <= FOOTER_TOP, `${place}: the band of “${message.slice(0, 16)}” stays between the page and the footer (${surface.y}+${surface.h})`);
    for (const [id, control] of view.controls) assert.equal(overlaps(surface, control), false, `${place}: the band of “${message.slice(0, 16)}” covers ${id}`);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(message, box.w, box.h, box.size, box.lineHeight, widths);
      assert.ok(size >= box.size, `“${message}”: drawn at ${size} in ${box.w}x${box.h} (in ${reading(read)})`);
    }
  }
  // The ones a player can meet are drawn among the screens the tests read: in the band of a page for all of them,
  // in the band of an archive page for what a save fails with.
  const screens = [...textScreens()];
  const drawnIn = (message, layer, y) => screens.some(([, view]) => view.texts.some(box => box.layer === layer && box.value === message && box.y === y));
  for (const message of met.atOpening) assert.ok(drawnIn(message, 'SaveWarning', FEEDBACK_TOP + 6), `“${message}” is drawn in the band of a page among the screens`);
  for (const message of met.ofASave) {
    assert.ok(drawnIn(message, 'SaveWarning', FEEDBACK_TOP + 6), `“${message}” is drawn in the band of a page among the screens`);
    assert.ok(drawnIn(message, 'SaveWarning', ARCHIVE_FEEDBACK_TOP + 6), `“${message}” is drawn in the band of an archive page among the screens`);
  }
  // As it was, in the one line of 44 the band had: [the size, the lines], as the engine drew it on the 047 build.
  const inOneLine = text => { const size = drawnSize(text, 712, 44, 22, lineHeightOf(22, 44)); return [size, wrappedLines(text, size, 712).length]; };
  assert.deepEqual([atOpening[0], atOpening[1], atOpening[2], failedWrite].map(inOneLine), [[15, 1], [15, 2], [22, 1], [15, 2]],
    'as it was: the profile that cannot be read at 15 on one line, the same with a legacy save beside it at 15 on two, a storage that cannot be read at 22, a refused write at 15 on two');
  // The lines the band takes: one to 32 characters, two to 60, three beyond; two at most on an archive page, where
  // the actions begin at 1292. [the height of the text's box, its line height].
  const shape = (text, place) => {
    const box = screen(place === 'page' ? snapshots.firstRegion : snapshots.won, { ...(place === 'page' ? { tab: 'home' } : editor), saveError: text }).texts.find(entry => entry.layer === 'SaveWarning');
    return [box.h, box.lineHeight];
  };
  for (const [length, page, archivePage] of [[32, [44, 31], [44, 31]], [33, [56, 28], [56, 28]], [60, [56, 28], [56, 28]], [61, [84, 28], [56, 28]], [74, [84, 28], [56, 28]]]) {
    assert.deepEqual(shape('字'.repeat(length), 'page'), page, `a message of ${length} characters on a page`);
    assert.deepEqual(shape('字'.repeat(length), 'archive'), archivePage, `a message of ${length} characters on an archive page`);
  }
  // What the band is painted on: 6 above the text and 6 below it, and the band of three lines ends at 1416, above
  // the footer at 1442.
  const painted = (state, setup, message) => feedbackSurfaces(screen(state, { ...setup, saveError: message }), message);
  assert.deepEqual([32, 46, 74].map(length => painted(snapshots.firstRegion, { tab: 'home' }, '字'.repeat(length)).h), [58, 68, 96]);
  assert.equal(painted(snapshots.firstRegion, { tab: 'home' }, '字'.repeat(74)).y + painted(snapshots.firstRegion, { tab: 'home' }, '字'.repeat(74)).h, 1416);
  const onArchivePage = painted(snapshots.won, editor, '字'.repeat(60));
  assert.deepEqual([onArchivePage.y, onArchivePage.y + onArchivePage.h], [1218, 1286]);
});

test('every message of the storage fits the notice that shows it', () => {
  // The notice has two lines of 684 at 23 — 58 characters —, and the longest message of the storage has 74: the
  // message of an imported campaign with the sentence of a legacy save behind it was drawn at 18 on the 047 build.
  // Where the notice begins at 1320 it takes a third line for such a message.
  const { notice, met } = storageMessages();
  const noticeOf = message => screen(snapshots.firstRegion, { tab: 'home', toast: message }).texts.find(box => box.layer === 'Notice');
  assert.equal(notice.length, 121);
  assert.equal(met.notice.length, 12, 'the ones a player can meet');
  for (const message of notice) {
    const box = noticeOf(message);
    assert.deepEqual([box.value, box.size, box.w], [message, 23, 684]);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(message, box.w, box.h, box.size, box.lineHeight, widths);
      assert.ok(size >= box.size, `“${message}”: drawn at ${size} in ${box.w}x${box.h} (in ${reading(read)})`);
    }
  }
  const screens = [...textScreens()];
  for (const message of met.notice) assert.ok(screens.some(([, view]) => view.texts.some(box => box.layer === 'Notice' && box.value === message)), `“${message}” is drawn in the notice among the screens`);
  const longest = notice.reduce((longest, message) => longest.length >= message.length ? longest : message);
  assert.equal(longest, met.notice.find(message => message.includes('已读取有限资源v2战役副本') && message.includes('检测到旧版v1单机存档')), 'the longest is the message of an imported campaign with the sentence of a legacy save behind it');
  assert.deepEqual([longest.length, noticeOf(longest).h, noticeOf(longest).lineHeight], [74, 84, 28], 'and it takes the third line');
  assert.deepEqual([drawnSize(longest, 684, 56, 23, lineHeightOf(23, 56)), wrappedLines(longest, 18, 684).length], [18, 2], 'as it was, in two lines of 56: drawn at 18');
  assert.deepEqual([58, 59].map(length => noticeOf('字'.repeat(length)).h), [56, 84], 'two lines to 58 characters, three beyond');
  // On an archive page the notice has the 68 pixels between the page and its actions, and keeps its two lines.
  assert.equal(screen(snapshots.won, { tab: 'archives', ...archived(), toast: '字'.repeat(74) }).texts.find(box => box.layer === 'Notice').h, 56);
  // The sentence of a library too full for a new campaign, as the storage words it now: no line of it begins with a
  // closing mark in any reading. As it was to 047, its second line began with the bracket.
  const full = met.notice.find(message => message.includes('不能开始无法封存'));
  assert.equal(full, '新建战役已取消，原档案与当前进度未更改：统一档案已满，已有24份；不能开始无法封存的新战役。');
  for (const read of READINGS) {
    const [, widths] = read;
    assert.deepEqual(faultsOf(wrappedLines(full, 23, 684, widths), 23, widths), [], `“${full}” (in ${reading(read)})`);
  }
  const was = full.replace(/统一档案已满，已有(\d+)份；不能开始无法封存的新战役。/, '统一档案已满（$1份），不能开始无法封存的新战役；原档案与战役未更改。');
  for (const [font, widths] of FONTS) assert.deepEqual(faultsOf(wrappedLines(was, 23, 684, widths), 23, widths), ['a line starts with “），不能开始无法封存的新战役；原档案与战役未更改。”'], `as it was, in ${font}`);
});

test('the report of a unified land says where it stands online, and when the final state was not saved', () => {
  // Two sentences no scenario had drawn: the report in the server's mode, and with a final state that could not be
  // saved. Each has the two lines of the report's subtitle, 636 wide at 25, at its written size.
  const dialogs = Object.fromEntries(campaignDialogViews().map(([name, view]) => [name, view]));
  const subtitle = name => dialogs[name].texts.find(box => box.layer === 'Overlay' && box.w === 636);
  const names = ['victory report', 'victory report online', 'victory report, the final state not saved'];
  assert.deepEqual(names.map(name => subtitle(name).value), ['六州归一，本地档案已封存。可配置练习编队；联机必须在服务器模式独立完成成长。',
    '六州归一，服务器已记录本次统一。到档案配置兵员与补给，再进入逐鹿创建或加入房间。', '六州统一，但本次封存尚未安全保存。请勿关闭页面，返回后重试保存。']);
  for (const name of names) for (const read of READINGS) {
    const [, widths] = read, box = subtitle(name), size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
    assert.ok(size >= box.size, `${name}: “${box.value}” drawn at ${size} (in ${reading(read)})`);
    assert.equal(wrappedLines(box.value, size, box.w, widths).length, 2, `${name}: two lines (in ${reading(read)})`);
  }
  // Under the report, hidden by it, the band says what the storage said.
  assert.equal(dialogs[names[2]].texts.find(box => box.layer === 'SaveWarning').value, MESSAGES.saveError);
});

// ---- 049: where the page breaks a text at a mark ----
// A text the page breaks itself (atMarks), as the estimate lays it out in a reading: drawn at its written size, a
// paragraph a line where the page broke it, and nothing the rule of wrapped text finds. The lines are given back.
function assertAtMarks(name, box, read) {
  const [, widths] = read, paragraphs = String(box.value).split('\n');
  const size = drawnSize(String(box.value), box.w, box.h, box.size, box.lineHeight, widths);
  assert.equal(size, box.size, `${name}: drawn at ${size}, not ${box.size} (in ${reading(read)})`);
  const lines = paragraphs.flatMap(paragraph => wrappedLines(paragraph, size, box.w, widths));
  if (paragraphs.length > 1) assert.deepEqual(lines, paragraphs, `${name}: a paragraph a line (in ${reading(read)})`);
  assert.deepEqual(faultsOf(lines, size, widths), [], `${name}: by the rule of wrapped text (in ${reading(read)})`);
  return lines;
}

test('a sentence the rules write is broken after its mark, whatever its numbers weigh', () => {
  // The engine fills a line to its edge and breaks a Chinese sentence between any two characters. Where the report of
  // a battle breaks then depends on how many digits its strengths and its losses carry — as the 048 build drew the two
  // reports of its campaign run, in the dialog of a report (636 wide, 25):
  const won = '攻克玄京城，战力7128对5766，损失10。战利品已入库，溢出不保留；请安抚属地。', lost = '未能攻克岚口关，战力110对119，损失5。未获得战利品，可休养征兵后再战。';
  assert.deepEqual([wrappedLines(won, 25, 636), wrappedLines(lost, 25, 636)],
    [['攻克玄京城，战力7128对5766，损失10。战利品已入', '库，溢出不保留；请安抚属地。'], ['未能攻克岚口关，战力110对119，损失5。未获得战利', '品，可休养征兵后再战。']],
    'as the 048 build drew them: “入库” and “战利品” cut in two');
  // Read on that build with every count of digits a campaign reaches: of 186 such reports 107 cut a word, and of 288
  // entries of the chronicle the larger part. The page breaks such a text itself (atMarks): after the end of a sentence
  // where one has room, else after the end of a clause; at the mark that leaves both lines the most room; two pixels
  // of room at least on either side, six characters at least on each, and no mark left to begin the second line. It
  // measures as the engine measures a label — here with the widths of the font the game is played in; the page
  // measures with the canvas of a browser. The rule by itself, on characters of one em:
  const page = screen(snapshots.start), at = (text, size, width) => String(page.ctx.atMarks(text, size, width));
  assert.equal(at('工匠待命 · 资源充足，可开工。', 23, 708), '工匠待命 · 资源充足，可开工。', 'what fits a line is not broken');
  assert.equal(at('一二三，四。', 10, 40), '一二三，四。', 'nor a text too short to be two lines of six characters');
  // A text broken already: one of two lines that each fit, and a mark with room if the whole were read as one line.
  assert.equal(at('一二三四五六，\n一二三四五六七八九十。', 10, 150), '一二三四五六，\n一二三四五六七八九十。', 'nor a text broken already');
  assert.equal(at('一二三四五六七八，' + '一'.repeat(20), 10, 150), '一二三四五六七八，' + '一'.repeat(20), 'nor one whose only mark leaves the second line too long');
  assert.equal(at('一二三四五六七八，一二三四五六七八。一二三四五六七八九。', 10, 240), '一二三四五六七八，一二三四五六七八。\n一二三四五六七八九。', 'among the marks that have room, the one with the most');
  assert.equal(at('一'.repeat(11) + '，二，' + '三'.repeat(4) + '，' + '四'.repeat(11) + '。', 10, 200), '一'.repeat(11) + '，二，\n' + '三'.repeat(4) + '，' + '四'.repeat(11) + '。', 'among the ends of clauses that have room, the one with the most: not the first, nor the last');
  assert.equal(at('一'.repeat(12) + '；' + '二'.repeat(5) + '。' + '三'.repeat(6), 10, 200), '一'.repeat(12) + '；' + '二'.repeat(5) + '。\n' + '三'.repeat(6), 'a semicolon ends a clause: the full stop after it is taken over it');
  assert.equal(at('一'.repeat(13) + '，' + '一'.repeat(5) + '。' + '一'.repeat(11), 10, 210), '一'.repeat(13) + '，' + '一'.repeat(5) + '。\n' + '一'.repeat(11), 'the end of a sentence over the end of a clause that has more room');
  assert.equal(at('一'.repeat(13) + '，' + '一'.repeat(5) + '。' + '一'.repeat(10), 10, 200), '一'.repeat(13) + '，\n' + '一'.repeat(5) + '。' + '一'.repeat(10), 'where no end of a sentence has room, the end of a clause');
  assert.equal(at('一二三四五六七八九十。；' + '一'.repeat(8) + '。', 10, 150), '一二三四五六七八九十。；\n' + '一'.repeat(8) + '。', 'no mark is left to begin the second line: the cut comes after the two');
  assert.equal(at('一'.repeat(10) + '，' + '一'.repeat(6), 10, 112), '一'.repeat(10) + '，' + '一'.repeat(6), 'two pixels of room are not more than two');
  assert.equal(at('一'.repeat(10) + '，' + '一'.repeat(6), 10, 113), '一'.repeat(10) + '，\n' + '一'.repeat(6), 'three are');
  // At the end of a sentence the rule does not ask which mark has the most room: the two pixels are all that keeps such an
  // end with exactly two from being taken.
  assert.equal(at('一'.repeat(10) + '。' + '一'.repeat(6), 10, 112), '一'.repeat(10) + '。' + '一'.repeat(6), 'two pixels of room are not more than two at the end of a sentence either');
  assert.equal(at('一'.repeat(10) + '。' + '一'.repeat(6), 10, 113), '一'.repeat(10) + '。\n' + '一'.repeat(6), 'three are, at the end of a sentence');
  assert.equal(at('一'.repeat(12) + '。' + '一二三四。', 10, 140), '一'.repeat(12) + '。' + '一二三四。', 'five characters are too few for a line');
  assert.equal(at('一'.repeat(12) + '。' + '一二三四五。', 10, 140), '一'.repeat(12) + '。\n' + '一二三四五。', 'six are enough');

  // Every sentence the rules write for a battle — their own words, as assets/Rules.ts writes them —, with every count
  // of digits a campaign reaches: a strength to five digits (23,378 is what a campaign built up by rule actions to
  // the end of its ledger forecasts against the capital), a defense to four, losses to three behind a strength of four
  // digits, and a place of four characters.
  const source = readFileSync(new URL('../assets/Rules.ts', import.meta.url), 'utf8');
  assert.ok(source.includes("const text = `${won ? '攻克' : '未能攻克'}${site.name}，战力${estimate.attack}对${estimate.defense}，损失${losses}。${won ? '战利品已入库，溢出不保留；请安抚属地。' : '未获得战利品，可休养征兵后再战。'}`"), 'the rules still write the sentence of a battle as it is read here');
  const far = rules.SITES.map(site => site.name).sort((a, b) => b.length - a.length)[0], near = rules.SITES[0].name;
  assert.deepEqual([far.length, near.length, rules.SITES.every(site => site.name.length === 3 || site.name === far)], [4, 3, true], 'places are named with three characters, the capital with four');
  const sentences = [];
  for (const name of [near, far]) for (const victory of [true, false]) for (const attack of [99, 999, 9999, 23378]) for (const defense of [55, 999, 8044]) for (const losses of [9, 99, 526])
    sentences.push(`${victory ? '攻克' : '未能攻克'}${name}，战力${attack}对${defense}，损失${losses}。${victory ? '战利品已入库，溢出不保留；请安抚属地。' : '未获得战利品，可休养征兵后再战。'}`);
  assert.equal(sentences.length, 144, 'two names, won and lost, four, three and three counts of digits');
  const told = sentence => { const at = sentence.indexOf('。') + 1; return [sentence.slice(0, at), sentence.slice(at)]; };
  // The dialog of a report: the telling on one line, what follows on the other.
  const state = clone(snapshots.firstRegion);
  const report = sentence => { state.lastBattle = { ...state.lastBattle, text: sentence }; return screen(state, { modal: 'result' }).texts.find(box => box.layer === 'Overlay' && box.w === 636 && box.size === 25); };
  let box = report(sentences[0]);
  assert.deepEqual([box.x, box.y, box.w, box.h, box.size], [72, (HEIGHT - 668) / 2 + 101, 636, 70, 25], 'the subtitle of the dialog, where it was');
  for (const sentence of sentences) {
    box = report(sentence);
    assert.equal(box.value, told(sentence).join('\n'), `the report of “${sentence.slice(0, 14)}…”`);
    for (const read of READINGS) assertAtMarks(`the report of “${sentence.slice(0, 14)}…”`, box, read);
  }
  // The chronicle shows the last eight entries (665 wide, 24). As it was, in the font the game is played in:
  for (const [text, first, second] of [
    ['第157日 · 攻克竹影寨，战力99对55，损失9。战利品已入库，溢出不保留；请安抚属地。', '第157日 · 攻克竹影寨，战力99对55，损失9。战利品已入', '库，溢出不保留；请安抚属地。'],
    [`第37日 · 青岚州施行民生政策。${rules.policyDescription('civil')}`, '第37日 · 青岚州施行民生政策。民生：本州粮税+50%，其他', '采集也+25%；青岚政策亦影响家园。不增加储量或仓容。'],
    [`第12345日 · 青岚州施行军备政策。${rules.policyDescription('military')}`, '第12345日 · 青岚州施行军备政策。军备：全军基础战力+4', '%，六州最多24%；不发放物资，不增加军额或仓容。']])
    assert.deepEqual(wrappedLines(text, 24, 665), [first, second], `as the engine alone broke “${text.slice(0, 20)}…”`);
  const logsOf = logs => screen({ ...state, logs }, { tab: 'chronicle', chroniclePage: 'logs' }).texts.filter(text => text.layer === 'Page' && text.x === 66 && text.w === 665);
  const asWritten = ([day, sentence]) => `第${day}日 · ${sentence}`, afterTheTelling = ([day, sentence]) => `第${day}日 · ${told(sentence).join('\n')}`;
  const entries = [];
  for (const day of [5, 157, 1000, 12345]) for (const sentence of sentences.filter((_, index) => index % 2 === 0)) entries.push([day, sentence]);
  assert.equal(entries.length, 288, 'every other sentence behind a day of one, three, four and five digits');
  // Every entry is broken by the page and drawn at full size, and its first line ends with a mark: after the telling
  // where that has room — 282 of the 288 —, else after the comma that closes the strengths: a capital not taken
  // behind a day of four or five digits by the largest numbers, where the telling with the day in front is more than
  // a line holds. AT_A_CLAUSE names them by the counts of digits of the attack, the defense and the losses.
  let atAClause = 0;
  for (let at = 0; at < entries.length; at += 8) {
    const shown = entries.slice(at, at + 8), drawn = logsOf(shown.map(asWritten));
    assert.equal(drawn.length, 8, `eight entries from the ${at}th`);
    // The chronicle reads from the newest.
    for (const [index, text] of drawn.entries()) {
      const entry = shown[7 - index], [first] = text.value.split('\n');
      assert.equal(text.value.replaceAll('\n', ''), asWritten(entry), `the entry of “${asWritten(entry).slice(0, 16)}…”: the same characters`);
      assert.match(first, /[。，；：、！？]$/, `the first line of “${asWritten(entry).slice(0, 16)}…” ends with a mark: “${first.slice(-10)}”`);
      if (text.value !== afterTheTelling(entry)) { atAClause++; assert.equal(first, `第${entry[0]}日 · ${/^(未能攻克山河帝都，战力\d+对\d+，)/.exec(entry[1])[1]}`, `“${asWritten(entry).slice(0, 20)}…”: broken after the strengths`); }
      // In the fonts as measured, and in each with its Latin part narrower. In one with its Latin part wider by five
      // percent the telling of some of these is a few pixels more than a line holds: the page, which measures with the
      // font it draws in, would break them elsewhere there.
      for (const read of READINGS.filter(([, , by]) => by <= 1)) assertAtMarks(`the entry of “${asWritten(entry).slice(0, 16)}…”`, text, read);
    }
  }
  assert.deepEqual(atAClause, 6, 'six entries broken after the strengths: the capital not taken on a day of four or five digits, by strengths of five digits, by losses of three');
  // The entries of a policy, composed as choosePolicy composes them. As the 048 build drew them: “其他” / “采集” behind a
  // day of three digits, “+4” / “%” behind one of five. The civil one is broken by the page after the comma of its first
  // clause — its second line is three pixels short of the box in the font the game is played in —, the military one
  // likewise behind a day of at most three digits; behind a day of four or five its first clause is more than a line
  // holds, and it is left to the engine, which breaks it after that comma.
  assert.ok(source.includes("const message = `${REGIONS[region].name}施行${policy === 'civil' ? '民生' : '军备'}政策。${policyDescription(policy)}`;"), 'the rules still write the entry of a policy as it is read here');
  const policies = [];
  for (const region of rules.REGIONS) for (const policy of ['civil', 'military']) for (const day of [5, 157, 1000, 12345])
    policies.push([`第${day}日 · ${region.name}施行${policy === 'civil' ? '民生' : '军备'}政策。${rules.policyDescription(policy)}`, policy === 'civil' || day <= 157]);
  for (const [value, broken] of policies) {
    const [text] = logsOf([value]);
    assert.equal(text.value.includes('\n'), broken, `the entry of “${value.slice(0, 22)}…”: broken by the page, or left to the engine`);
    // In the fonts as measured, and in each with its Latin part narrower (the second line of the civil one is three
    // pixels short of the box as measured: a font with its Latin part wider would not hold it, and the page would
    // leave it to the engine there).
    for (const read of READINGS.filter(([, , by]) => by <= 1)) {
      const first = assertAtMarks(`the entry of “${value.slice(0, 22)}…”`, text, read)[0];
      // Every first line ends with a mark but that of the military policy behind a day of five digits, which the engine
      // breaks after “+4”.
      if (read === READINGS[0] && (broken || /^第\d{1,4}日/.test(value))) assert.match(first, /[。，；：、！？]$/, `the first line of “${value.slice(0, 22)}…” ends with a mark: “${first.slice(-10)}”`);
    }
  }
  // The line of reasons of the archive editor: a reason ends with a full stop, the next follows behind a semicolon.
  // As the 048 build drew it: "…。；出" / "征价值4001超过上限4000。".
  assert.deepEqual(wrappedLines('至少选择1名兵员。；运输重量801超过上限800。；出征价值4001超过上限4000。', 23, 708), ['至少选择1名兵员。；运输重量801超过上限800。；出征价值4001超', '过上限4000。'], 'as the 048 build drew it');
  const setup = archived(), archive = setup.profile.archives[0], ready = setup.profile.loadouts[archive.id];
  const soldiers = { ...ready, army: { ...archive.army }, resources: Object.fromEntries(rules.RESOURCE_KEYS.map(key => [key, 0])) };
  const supplies = { ...ready, army: Object.fromEntries(rules.UNITS.map(unit => [unit.id, 0])), resources: { ...archive.resources } };
  const reasons = view => view.texts.find(box => box.layer === 'Page' && box.x === 36 && box.y === 1156);
  for (const [name, draft, lines] of [['the whole army taken along', soldiers, ['行军粮草不足，至少需要66粮食。；', '运输重量1388超过上限800。；出征价值7149超过上限4000。']],
    ['every supply taken along', supplies, ['至少选择1名兵员。；运输重量24065超过上限800。；', '出征价值37929超过上限4000。']]]) {
    box = reasons(screen(snapshots.won, { ...setup, archiveView: 'loadout', draft }));
    assert.deepEqual(box.value.split('\n'), lines, `${name}: a reason or two on a line, none begun with the semicolon`);
    for (const read of READINGS) assertAtMarks(name, box, read);
  }
  // What fits a line is left as it was.
  assert.equal(reasons(screen(snapshots.won, { ...setup, archiveView: 'loadout', draft: ready })).value, '✓ 配置符合本地预算，可保存；不代表已进入对战。');
});

test('the index line of the archive editor takes two lines, whatever the archive, the day and the strength weigh', () => {
  // One line of 700 at 19 held the archive, the day, the strength and the sentence that the limits are not a standard
  // of matchmaking within two digits of its edge: 681 with the first of one archive. From the tenth archive on, and
  // with a fourth digit in the day before a strength of five digits, the engine drew it at 18 — 46 of 80 lines read
  // on the 048 build. [the size it was drawn at, the lines it took], as it was, in the font the game is played in:
  const asItWas = (count, day) => { const text = `第 ${count} / ${count} 份 · 第${day}日统一 · 基础战力 5497 · 上限为调试参数，非正式匹配标准`; const size = drawnSize(text, 700, 30, 19, lineHeightOf(19, 30)); return [size, wrappedLines(text, size, 700).length]; };
  assert.deepEqual([[1, 162], [10, 162], [24, 12345]].map(([count, day]) => asItWas(count, day)), [[19, 1], [19, 1], [19, 1]], 'the first of one archive at 19; the tenth, and the last of twenty-four behind a day of five digits, at 18');
  // Two lines now, each its own sentence, in a box of 48 under the two labels of the budget.
  const setup = archived(), archive = setup.profile.archives[0], ready = setup.profile.loadouts[archive.id];
  // The archive of the fixture under another identity and another day, as the archive module accepts one.
  const archiveAt = (at, day) => ({ ...archive, campaignId: `test-${at}`, id: `local:test-${at}`, day, finalState: { ...archive.finalState, day } });
  const soldiers = { ...ready, army: { ...archive.army }, resources: Object.fromEntries(rules.RESOURCE_KEYS.map(key => [key, 0])) };
  for (const [count, day] of [[1, 162], [9, 999], [10, 162], [12, 1000], [24, 12345]]) {
    const archives = Array.from({ length: count }, (_, at) => archiveAt(at, day)), chosen = archives.at(-1);
    const view = screen(snapshots.won, { ...setup, archiveView: 'loadout', draft: { ...soldiers, archiveId: chosen.id }, profile: { archives, loadouts: { [chosen.id]: ready }, selectedArchiveId: chosen.id } });
    const line = view.texts.find(box => box.layer === 'Page' && String(box.value).includes('上限为调试参数'));
    assert.deepEqual([line.value, line.x, line.y, line.w, line.h, line.size, line.lineHeight],
      [`第 ${count} / ${count} 份 · 第${day}日统一 · 基础战力 5497\n上限为调试参数，非正式匹配标准`, 42, 588, 700, 48, 19, 24], `${count} archives, the day ${day}`);
    for (const read of READINGS) assertAtMarks(`the index line with ${count} archives on day ${day}`, line, read);
    // Inside the dark panel as it was, clear of the two tabs below, under the two labels as they were drawn.
    const panel = view.rectangles.find(rect => rect.layer === 'Page' && rect.x === 24 && rect.y === 542);
    assert.deepEqual([panel.w, panel.h, inside(line, panel)], [732, 96, true], 'the panel as it was, the line inside it');
    for (const [id, control] of view.controls) assert.equal(overlaps(line, control), false, `${id} covers the index line`);
    const above = view.texts.filter(box => box.layer === 'Page' && (box.value.startsWith('载重') || box.value.startsWith('军力价值')));
    assert.deepEqual(above.map(box => [box.y, box.h]), [[548, 40], [548, 40]], 'the two labels above it, in a box of 40');
    for (const box of above) {
      assert.equal(overlaps(box, line), false, `“${box.value}” reaches the index line`);
      for (const read of READINGS) {
        const [, widths] = read;
        assert.equal(drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths), drawnSize(box.value, box.w, 44, box.size, lineHeightOf(26, 44), widths), `“${box.value}”: drawn as it was in a box of 44 (in ${reading(read)})`);
      }
    }
  }
});
