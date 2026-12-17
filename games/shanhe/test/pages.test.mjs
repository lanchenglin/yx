import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as rules from '../assets/Rules.ts';
import { BATTLE_NODES, BATTLE_RULES } from '../assets/Battle.ts';
import { foeAwayNotice } from '../assets/BattleStatus.ts';
// From 067: the report of a draft, to ask whether the page writes its amounts as the module gives them.
import { assessLoadout } from '../assets/Archives.ts';
// From 056: the client's one sentence of a command whose result is not known, which the page's poll shows.
import { PENDING_REMINDER } from '../assets/NetworkClient.ts';
import { SHEET, SHORTEST_SHEET, sheetScale, sheetTooSmall } from '../assets/SheetFit.ts';
import {
  SCALE, FEEDBACK_TOP, ARCHIVE_FEEDBACK_TOP, FOOTER_TOP, WIDTH, HEIGHT, overlaps, inside, overlapSize, clone, roomCodeInput,
  snapshots, screen, online, cssSize, matchFixture, lineHeightOf, lineHeightAssignments, RESOURCE_NAMES,
  htmlInputOf, ENGINE_TERMS, rightHtmlInputMatrix, rightHtmlInputsOfTheEngine,
} from './screen-harness.mjs';
import { campaignPages, campaignDialogViews, campaignStates, onlineScreens, textScreens, archived, feedbackMessages as MESSAGES } from './screen-scenarios.mjs';
import { storageMessages } from './storage-messages.mjs';
import { campaignMessages, completeCampaign } from './campaign-helper.mjs';
import { renderedSize, drawnSize, drawnWidth, textReport, lineWidth, wrappedLines, FONTS, scaled } from './text-fit.mjs';

// Every screen — campaign pages, footer, dialogs, the archive editor and the online
// screens — is drawn with fixed 780x1688 coordinates. These tests run the real drawing
// code in ordinary game states (see screen-scenarios.mjs) and read back the controls it
// registers, so a small or overlapping target fails here before a 25 minute browser run.
// They never replace what the browser checks with real input.

const ids = view => [...view.controls.keys()].sort();
// From 055: a text as its sentence, whatever lines the page broke it into (the page breaks the reminder, the notices of the storage
// and the band of a failed save itself; the box shows the sentence with a line break in it). And whether the clauses of a sentence fit a
// box, read by itself — the rule of the wrap by clauses asks it of a sentence the page left whole though it wraps. A clause ends
// after a mark of ‘。，；：、！？’ with the marks and the closers that follow it. The clauses,
// next to each other in their order, make from `least` to `lines` lines, each four characters at least and within the box at `size`
// with more than two units to spare. The page does the same in atClauses by trying every place to cut; this walks the clauses from
// the start and stops at the first way that fits.
const unbroken = value => String(value).replaceAll('\n', '');
const MARK = '。，；：、！？';
const byItsClauses = (text, size, width, lines, least) => {
  const clauses = [];
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    if (!MARK.includes(text[at])) continue;
    let end = at + 1;
    while (end < text.length && (MARK + '”’）】》').includes(text[end])) end++;
    clauses.push(text.slice(start, end)); start = end; at = end - 1;
  }
  if (clauses.length < least) return false;
  clauses[clauses.length - 1] += text.slice(start);
  const fits = pieces => pieces.length >= least && pieces.every(piece => [...piece].length >= 4 && lineWidth(piece, size) < width - 2);
  const walk = (begin, pieces) => {
    if (begin === clauses.length) return fits(pieces);
    if (pieces.length === lines) return false;
    for (let end = begin + 1; end <= clauses.length; end++) if (walk(end, [...pieces, clauses.slice(begin, end).join('')])) return true;
    return false;
  };
  return walk(0, []);
};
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
  const text = view.texts.find(box => unbroken(box.value) === message);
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
  assert.equal(view.texts.some(box => box.layer === 'Notice' && unbroken(box.value) === MESSAGES.toast), true, 'the day notice returns once the reminder is gone');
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

test('no text reaches into a control on any checked screen', () => {
  // From 052. The chronicle's record drew its last two lines across the three buttons under it (on the 051 build: eight rows where
  // six fit). A text is read by the lines the engine draws — their width at the size drawn, from where the alignment sets them — and by
  // the height of its box, since a longer text fills it; it must not reach into a control it is not inside of. The tags of the map
  // places and the strength written under a battlefield place lie over their own areas by design; a dialog covers the page under it;
  // the window notice covers everything but its own button.
  const MAPS = ['site:', 'battle-node:'];
  let read = 0, screens = 0, late;
  for (const [name, view, dialog] of textScreens()) {
    screens++;
    if (name === 'chronicle records late in the campaign') late = view;
    const notice = view.texts.some(box => box.layer === 'WindowNotice');
    for (const box of view.texts) {
      if (notice ? box.layer !== 'WindowNotice' : dialog && box.layer === 'Page') continue;
      const drawn = drawnWidth(box);
      for (const [id, control] of view.controls) {
        if (notice ? id !== 'window-continue' : MAPS.some(family => id.startsWith(family))) continue;
        read++;
        assert.ok(!overlaps(drawn, control) || inside(drawn, control), `${name}${dialog ? ' (dialog)' : ''}: “${box.value.slice(0, 24)}” reaches into ${id} (${drawn.x}, ${drawn.y} ${drawn.w}x${drawn.h})`);
      }
    }
  }
  assert.ok(screens > 150 && read > 20000, `${screens} screens, ${read} texts read against controls`);
  // The model is asked of itself: where a text begins follows its alignment.
  const box = { value: '四十二地已统一。', x: 100, y: 200, w: 600, h: 40, size: 28, align: 'left' };
  const alone = drawnWidth(box);
  assert.equal(alone.x, 100, 'a text on the left begins at the left of its box');
  assert.equal(alone.w, lineWidth(box.value, alone.size), 'as wide as its line');
  for (const [align, begins] of [['center', 100 + (600 - alone.w) / 2], ['right', 700 - alone.w]]) {
    assert.equal(drawnWidth({ ...box, align }).x, begins, `a text on the ${align} begins ${begins}`);
  }
  assert.deepEqual([drawnWidth({ ...box, h: 90 }).h, drawnWidth({ ...box, value: '字'.repeat(60) }).w <= 600], [90, true], 'the height of its box, never wider than its box');
  // … and a text the engine draws a size larger than written is read at that size (232, where the written size would read 224).
  assert.deepEqual([drawnWidth({ ...box, h: 60 }).size, drawnWidth({ ...box, h: 60 }).w], [29, lineWidth(box.value, 29)], 'read at the size drawn');
  assert.ok(late.texts.some(box => box.align === 'center') && late.texts.some(box => box.align === 'left'), 'the recorder keeps where each text is set');
  const rows = view => view.texts.filter(box => box.layer === 'Page' && box.x === 66 && box.w === 665).map(box => box.value);
  assert.equal(rows(late).length, 6, 'the record draws six rows, above the buttons');
  // Of more entries than rows, the newest six: the first row is the last entry.
  const entries = Array.from({ length: 9 }, (_, at) => `第${at + 1}日 · 第${at + 1}条。`);
  assert.deepEqual(rows(screen({ ...snapshots.start, logs: entries }, { tab: 'chronicle', chroniclePage: 'logs' })), entries.slice(-6).reverse(), 'the newest six, read from the newest');
});

test('nothing the village draws after the names of its buildings stands on a name', () => {
  // From 052. The villagers and the flag of the village are drawn after the names, and two of the three villagers stood on the
  // names of the farm and of the barracks (a red body over “农田” and over “兵营”) and the pole of the flag ran through “粮仓 ＋”
  // (seen on the 051 build). Everything drawn after the last name is read by the box it covers — a villager's body, his head, the
  // pole with its width, the cloth — and may not reach a name, whichever building is selected.
  const names = rules.BUILDINGS.map(building => building.name);
  for (const [name, state, selected] of [['first day', snapshots.start, 'farm'], ['mid campaign', snapshots.firstRegion, 'barracks'], ['unified', snapshots.won, 'hall']]) {
    const view = screen(state, { tab: 'home', selected });
    // The names are the 130 by 30 boxes of the village; the subtitle of the page and the title of the card begin with a name too.
    const labels = view.texts.filter(box => box.layer === 'Page' && box.w === 130 && box.h === 30 && names.some(n => box.value.startsWith(n)));
    assert.equal(labels.length, rules.BUILDINGS.length, `${name}: every building is named`);
    const after = [...view.rectangles, ...view.circles, ...view.lines, ...view.polygons].filter(shape => shape.layer === 'Page' && shape.order > labels.at(-1).order);
    const counted = (kind, is) => after.filter(shape => shape.kind === kind && is(shape)).length;
    // A pole is 55 long and 3 wide; the box it covers is 58 by 3.
    assert.deepEqual([counted('rect', shape => shape.w === 8 && shape.h === 12), counted('circle', shape => shape.r === 4 && shape.w === 8),
      counted('line', shape => shape.color === '#675d49' && shape.w === 3 && shape.h === 58), counted('poly', () => true)],
      [3, 3, 1, 1], `${name}: three villagers with their heads, and one flag`);
    for (const shape of after) for (const box of labels) {
      assert.equal(overlaps(shape, box), false, `${name}: a ${shape.kind} drawn over the village stands on “${box.value}” (${shape.x}, ${shape.y} ${shape.w}x${shape.h})`);
    }
  }
});

test('the room code and its placeholder are centred in the input box', () => {
  // From 052. The engine sets the two labels of an edit box at the top-left corner of its box and gives them its size; a label left
  // to the engine's default overflow (None) takes the size of its text instead, and so the code and the placeholder stood top-left
  // in the input from 012 to 051 (seen at 360x640 in the evidence of 012, 014, 037, 041 and 051). The labels keep the box and
  // centre their text in it. What the engine does with them is read by roomCodeInput, a model of the built engine; the model is
  // asked of itself below. The pictures of the build are what count in the end.
  // From 053: the rule reads where the text is drawn, not only the box of its label. The rule of 052 read the boxes and passed while
  // the code typed stood at the top of the input (read by pixels on the 052 export: the code 34.8 design units above the middle,
  // the placeholder in it): the engine sets a text label to the top when it is given to an edit box whose input mode is still ANY,
  // and a mode set later only turns wrapping off. The page sets the label to the middle again after the mode; the model keeps
  // the alignment the engine left, and is asked of itself below: a label left at the top is read at the top.
  const shown = roomCodeInput(online(snapshots.won, { tab: 'network', room: null, roomCode: 'UOVCRU' }));
  const centre = box => [box.x + box.w / 2, box.y + box.h / 2];
  const off = label => centre(label).map((side, at) => side - centre(shown)[at]);
  const centred = label => off(label).every(side => Math.abs(side) <= 2);
  assert.deepEqual([shown.x, shown.y, shown.w, shown.h], [44, 850, 692, 120], 'the input is where the page puts it');
  assert.deepEqual(shown.labels.map(label => label.value), ['UOVCRU', '点击输入6位房间码'], 'the code and the placeholder are read');
  // From 053: the rule is one function, asked of the page here and of itself below — a label left at the top must fail it.
  const judged = (name, label) => assert.ok(centred(label), `${name} “${label.value}” is drawn ${off(label).map(Math.round)} from the centre of the input (${label.x}, ${label.y} ${label.w}x${label.h} in ${shown.x}, ${shown.y} ${shown.w}x${shown.h})`);
  let read = 0;
  for (const [name, label] of [['the code', shown.labels[0]], ['the placeholder', shown.labels[1]]]) {
    read++;
    judged(name, label);
  }
  assert.equal(read, 2, 'both labels read');
  // The model of itself: a label left to the engine's default keeps only its text, where the engine sets it — the top-left corner
  // of the input, 2 to the right; the engine's 2 to the right is kept for a label that holds its box too.
  const bare = online(snapshots.won, { tab: 'network', room: null, roomCode: 'UOVCRU' });
  for (const node of [...bare.engine, ...bare.engine.flatMap(added => added.children)]) for (const part of node.parts) if ('horizontalAlign' in part) delete part.overflow;
  for (const [name, label] of [['the code'], ['the placeholder']].map(([name], at) => [name, roomCodeInput(bare).labels[at]])) {
    assert.deepEqual([label.overflow, label.x, label.y, label.h], [0, shown.x + 2, shown.y, 50.4], `${name} left to the engine's default stands at the top-left of the input, 50.4 high`);
    assert.equal(centred(label), false, `${name} left to the engine's default is ${off(label).map(Math.round)} from the centre: not centred`);
  }
  assert.equal(Math.abs(centre(shown.labels[0])[0] - centre(shown)[0]), 1, 'the engine sets the labels 2 to the right of a box 2 narrower: one off the centre');
  // The model of itself, 053: the code's label left at the top, as the engine leaves it, is read at the top — 34.8 above the middle,
  // the half of what is left of the box under the text 50.4 high — and the placeholder, whose label the engine never touches, in the middle.
  const topped = online(snapshots.won, { tab: 'network', room: null, roomCode: 'UOVCRU' });
  topped.engine.find(node => node.name === 'RoomCodeInput').parts.find(part => 'textLabel' in part).textLabel.verticalAlign = 0;
  const [code, placeholder] = roomCodeInput(topped).labels;
  assert.ok(Math.abs(off(code)[1] + 34.8) < 1e-9 && Math.abs(off(code)[0] - 1) < 1e-9, `the code, its label left at the top, is read ${off(code).map(Math.round)} from the middle of the input`);
  // Asked through the rule itself: the code left at the top fails it as it is asked of the page, the placeholder passes it.
  judged('the placeholder', placeholder);
  assert.throws(() => judged('the code', code), /is drawn 1,-35 from the centre/, 'the code left at the top fails the rule; the placeholder passes it');
  // The model of the engine asked of itself, 053: an edit box of the engine, made as the page makes one, sets a text label given to
  // it at the top while its mode is ANY, and a mode set later leaves the alignment — as was read on the 052 export.
  const Engine = topped.engine.find(node => node.name === 'RoomCodeInput').parts.find(part => 'textLabel' in part).constructor;
  const box = new Engine(), given = { verticalAlign: 1, enableWrapText: false };
  box.textLabel = given;
  assert.deepEqual([box.inputMode, given.verticalAlign, given.enableWrapText], [0, 0, true], 'a text label given to an edit box of the engine in the mode ANY is set to the top and made to wrap');
  box.inputMode = Engine.InputMode.SINGLE_LINE;
  assert.deepEqual([given.verticalAlign, given.enableWrapText], [0, false], 'a mode set later only turns wrapping off: the label stays at the top');
  given.verticalAlign = 1; box._updateTextLabel(); box.inputMode = Engine.InputMode.SINGLE_LINE;
  assert.equal(given.verticalAlign, 1, 'the alignment set after the mode holds: the engine lays the label out again and leaves it');
});

test('the engine’s HTML input lies on the input for the room code while it has the focus', () => {
  // From 053. While an edit box has the focus the engine hides its labels and shows an HTML input of its own over the canvas, moved by
  // a matrix from _updateMatrix. In it the centre of the view is added unscaled (edit-box-impl.ts of Creator 3.8.8), so on a page
  // drawn smaller than its design the element lies off the box: read on the 052 export, to the right and above — outside the
  // window at 360 wide, which the browser then scrolled to it — and nothing of what was typed was seen in the box. The page rights
  // the matrix once the engine has set it (rightHtmlInputsOfTheEngine, made when the page loads). Here the engine's arithmetic is
  // run as the engine writes it (HtmlInput of the harness) at the three windows of 052's readings: first as the engine leaves it,
  // which must come out as the readings did — that is what makes the arithmetic worth trusting — and then with the page's righter.
  // The readings on the build are what count in the end: room-input-probe.py reads the element there.
  assert.equal(typeof rightHtmlInputsOfTheEngine, 'function', 'the page has the two functions for the HTML input of the engine (053)');
  // The matrix as the browser wrote it out (six digits) and the rect of the element on the window, read on the 052 export; without
  // the righting at 360 wide the window had been scrolled to the element the moment it had the focus — 195 pixels at 360x640, 192 at
  // 360x800 —, added back to the rect here (the canvas stood at −195 and at −192 in the pictures of those readings).
  const READ_ON_052 = {
    desktop: { asTheEngineLeftIt: ['matrix(0.533175, 0, 0, 0.533175, 637.521, -776.82)', [639.52, 59.2, 368.96, 63.98]], byHand: ['matrix(0.533175, 0, 0, 0.533175, 455.459, -382.82)', [457.46, 453.2, 368.96, 63.98]] },
    touch: { asTheEngineLeftIt: ['matrix(0.379147, 0, 0, 0.379147, 290.815, -796.227)', [292.82, -201.73, 262.37, 45.5]], byHand: ['matrix(0.379147, 0, 0, 0.379147, 48.6823, -272.227)', [50.68, 322.28, 262.37, 45.5]] },
    phone: { asTheEngineLeftIt: ['matrix(0.461538, 0, 0, 0.461538, 230.308, -796.346)', [232.31, -51.73, 319.38, 55.38]], byHand: ['matrix(0.461538, 0, 0, 0.461538, 20.3078, -341.884)', [22.31, 402.73, 319.38, 55.38]] },
  };
  const view = online(snapshots.won, { tab: 'network', room: null, roomCode: 'UOVCRU' });
  const middle = box => [box.x + box.w / 2, box.y + box.h / 2];
  const near = (a, b, what, within = 0.01) => assert.ok(Math.abs(a - b) <= within, `${what}: ${a} against ${b}`);
  // The rule of itself, asked once it is defined and of what it says: asked before, it would throw for another reason (the name not
  // being defined yet) and so pass — which is how the rule with room for 300 went unseen in the first trial of the mutations.
  assert.throws(() => near(0, 0.02, 'near of itself'), /near of itself: 0 against 0\.02$/, 'near of itself: a fiftieth of a pixel is not near');
  const numbers = matrix => matrix.slice(7, -1).split(',').map(Number);
  const sides = (a, b) => [a.x - b.x, a.y - b.y, a.w - b.w, a.h - b.h];
  let read = 0;
  for (const [name, terms, readings] of [['1280x900', ENGINE_TERMS.desktop, READ_ON_052.desktop], ['360x640', ENGINE_TERMS.touch, READ_ON_052.touch],
    ['360x800 at 3', ENGINE_TERMS.phone, READ_ON_052.phone]]) {
    read++;
    const unit = terms.scale / terms.dpr;
    // The engine's arithmetic as the engine leaves it comes out as the readings of 052 did.
    const asTheEngineLeftIt = htmlInputOf(view, terms, { righted: false });
    numbers(readings.asTheEngineLeftIt[0]).forEach((n, at) => near(numbers(asTheEngineLeftIt.transform)[at], n, `${name}: the engine’s matrix`));
    sides(asTheEngineLeftIt.element, { x: readings.asTheEngineLeftIt[1][0], y: readings.asTheEngineLeftIt[1][1], w: readings.asTheEngineLeftIt[1][2], h: readings.asTheEngineLeftIt[1][3] })
      .forEach((side, at) => near(side, 0, `${name}: where the engine’s element lies`, 0.02));
    // Off the box by what the engine adds unscaled: the centre, in CSS pixels, less the unit — and its 2 CSS pixels on the left.
    assert.deepEqual(sides(asTheEngineLeftIt.element, asTheEngineLeftIt.box).map(Math.round), [Math.round(terms.centre[0] * (1 - unit) + 2), -Math.round(terms.centre[1] * (1 - unit)), 0, 0],
      `${name}: the engine’s element lies off the box by the centre of the view unscaled`);
    // With the page's righter the element lies on the box, one design unit to the right — the text of the engine's labels is set that
    // far right of the box, and the code is to stay put when the focus comes and goes — and its middle is where the code is drawn.
    const righted = htmlInputOf(view, terms);
    assert.deepEqual([righted.left, numbers(righted.transform).slice(0, 4)], [unit, numbers(asTheEngineLeftIt.transform).slice(0, 4)], `${name}: the scale of the element stays, its left becomes one design unit`);
    sides(righted.element, righted.box).forEach((side, at) => near(side, at === 0 ? unit : 0, `${name}: the element on the box, side ${at}`));
    middle(righted.element).forEach((side, at) => near(side, middle(righted.code)[at], `${name}: the text of the element where the code is drawn`));
    // The correction made by hand on the 052 export (the evidence of 052) is this matrix; its element stood the engine's 2 CSS pixels
    // further right, for by hand the left was not touched (the matrix was read to six digits, and made of those: a twentieth at most).
    numbers(readings.byHand[0]).forEach((n, at) => near(numbers(righted.transform)[at], n, `${name}: the matrix righted by hand`, 0.02));
    near(readings.byHand[1][0] - righted.element.x, 2 - unit, `${name}: by hand the element stood the engine's 2 CSS pixels further right`);
    near(readings.byHand[1][1], righted.element.y, `${name}: by hand the element stood at the top of the box`);
  }
  assert.equal(read, 3, 'three windows read');
  // From 054: the input has the engine's flag for capitals, and the engine's own input, shown as the engine shows it, is typed “text”
  // and drawn in capitals. As 053 left it — the flag an edit box is made with — it drew what was typed as typed, and the code stood in
  // capitals only once the focus had left the input. Read at the three windows alike: neither the flag nor what the engine makes of
  // it changes with the window.
  const editOf = view => view.engine.find(node => node.name === 'RoomCodeInput').parts.find(part => typeof part.inputFlag === 'number');
  for (const [name, terms] of [['1280x900', ENGINE_TERMS.desktop], ['360x640', ENGINE_TERMS.touch], ['360x800 at 3', ENGINE_TERMS.phone]]) {
    const shown = htmlInputOf(view, terms);
    assert.deepEqual([shown.inputFlag, shown.shownAs], [4, ['text', 'uppercase']], `${name}: the flag for capitals; the element typed “text”, drawn in capitals`);
    const asItWas = online(snapshots.won, { tab: 'network', room: null, roomCode: 'UOVCRU' });
    editOf(asItWas).inputFlag = 5;
    assert.deepEqual(htmlInputOf(asItWas, terms).shownAs, ['text', 'none'], `${name}: with the flag an edit box is made with, the element draws what is typed`);
  }
  // The label in capitals whatever case is typed in, as the engine's setter and its string keep it (edit-box.ts, _updateString); what is
  // typed is kept as typed. With the flag an edit box is made with the label shows what is typed.
  const typed = online(snapshots.won, { tab: 'network', room: null, roomCode: 'UOVCRU' }), box = editOf(typed);
  box.string = 'uovcru';
  assert.deepEqual([box.string, box.textLabel.string], ['uovcru', 'UOVCRU'], 'what is typed is kept as typed; the label shows it in capitals');
  const asItWas = online(snapshots.won, { tab: 'network', room: null, roomCode: 'UOVCRU' }), was = editOf(asItWas);
  was.inputFlag = 5; was.string = 'uovcru';
  assert.equal(was.textLabel.string, 'uovcru', 'as the engine leaves the flag, the label shows what is typed');
  // The righter of itself: a string that is not a matrix of six numbers is given back as it came; at unit 1 nothing moves; otherwise
  // the centre moves by centre * (unit − 1), and nothing else.
  for (const other of ['none', 'translate(10px, 0px)', 'matrix(1, 0, 0, 1, 0, 0, 0)', 'matrix(a, 0, 0, 1, 0, 0)', '']) assert.equal(rightHtmlInputMatrix(other, { x: 390, y: 844 }, 0.5), other);
  assert.equal(rightHtmlInputMatrix('matrix(1, 0, 0, 1, 5, -6)', { x: 390, y: 844 }, 1), 'matrix(1, 0, 0, 1,5,-6)', 'at unit 1 the matrix stays, as the browser writes it out');
  assert.equal(rightHtmlInputMatrix('matrix(2, 0, 0, 3, 5, -6)', { x: 390, y: 844 }, 0.5), 'matrix(2, 0, 0, 3,-190,416)', 'the centre moves by centre * (unit − 1), the rest as it came');
  // An edit box without the HTML input (a platform that has none) is left alone, and says so.
  for (const without of [class {}, class { static _EditBoxImpl = class {}; }, class { static _EditBoxImpl = class { _updateMatrix = 5; }; }]) {
    assert.equal(rightHtmlInputsOfTheEngine(without, () => 1, () => ({ x: 390, y: 844 })), false, 'nothing to right');
  }
  // Made once: asked twice, the engine's method is wrapped the second time no further, and runs once for each call.
  const ran = [], Fresh = class { static _EditBoxImpl = class { _updateMatrix() { ran.push('engine'); } }; };
  const asked = [rightHtmlInputsOfTheEngine(Fresh, () => 0.5, () => ({ x: 390, y: 844 })), rightHtmlInputsOfTheEngine(Fresh, () => 0.5, () => ({ x: 390, y: 844 }))];
  const wrapped = Fresh._EditBoxImpl.prototype._updateMatrix;
  new Fresh._EditBoxImpl()._updateMatrix();
  assert.deepEqual([asked, wrapped === Fresh._EditBoxImpl.prototype._updateMatrix, ran, Fresh._EditBoxImpl.prototype.righted], [[true, true], true, ['engine'], true], 'wrapped once');
  // The page makes it when it loads, with one design unit — the scale of the view over the device pixel ratio the engine keeps to —
  // and the centre, half the visible size; and says in its snapshot whether it is made, for the drivers on the build.
  const script = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  assert.match(script, /this\.htmlInputRighted = rightHtmlInputsOfTheEngine\(EditBox, \(\) => view\.getScaleX\(\) \/ screen\.devicePixelRatio,\n\s*\(\) => \(\{ x: view\.getVisibleSize\(\)\.width \/ 2, y: view\.getVisibleSize\(\)\.height \/ 2 \}\)\);/,
    'the page makes the righter when it loads');
  assert.match(script, /htmlInputRighted: this\.htmlInputRighted,/, 'the snapshot says whether it is made');
});

test('the notice of a finished match lies below the result card', () => {
  // From 052. During a match the notice takes the lowest place above the footer, for the orders end at 1374. A finished match is
  // painted on the same field, with its card from 1044 to 1354, and the notice went back to 1320: on the 051 build “已认输。” lay
  // over the bottom of the result card and hung out below it (touch-battle-result-b.png of run 363). The notice, and the band it
  // is painted on, may cover nothing the page paints under the map.
  // From 054: the panels the page paints under the map — a finished match paints its card there, a room without a result nothing.
  const paintedUnderTheMap = view => view.rectangles.filter(box => box.layer === 'Page' && box.w >= 500 && box.h >= 40 && box.y >= 700 && box.y < FOOTER_TOP);
  const { match, finished } = onlineScreens();
  for (const [name, room] of [['won', match({ phase: 'ended', battle: finished })], ['lost', match({ side: 'b', phase: 'ended', battle: finished })],
    ['a room without a result', match({ phase: 'ended', battle: null, reason: 'server restart' })]]) {
    const view = online(snapshots.won, { tab: 'network', room, toast: '已认输。' });
    const notice = feedbackSurfaces(view, '已认输。');
    assert.ok(notice.y >= FEEDBACK_TOP && notice.y + notice.h <= FOOTER_TOP, `${name}: the notice stays above the footer`);
    // With a card under the map the notice takes the lowest place above the footer; without one, where every page has it.
    // From 054: on a battlefield the band leaves three units of page over it and under it — it stood on the row of orders above and
    // on the footer below, with no pixel row of page between —, and its text three inside it: the room is 68, the band 62.
    assert.deepEqual([notice.x, notice.y, notice.w, notice.h], [32, room.battle ? 1377 : 1320, 716, room.battle ? 62 : 68], `${name}: where the notice is painted, the band of two lines`);
    if (room.battle) assert.ok(notice.y - 1374 >= 3 && FOOTER_TOP - notice.y - notice.h >= 3, `${name}: three units of page over the notice and under it (${notice.y} to ${notice.y + notice.h})`);
    // Under the map a finished match paints its card, and a room without a result nothing.
    const panels = paintedUnderTheMap(view);
    assert.deepEqual(panels.map(panel => [panel.x, panel.y, panel.w, panel.h]), room.battle ? [[24, 1044, 732, 310]] : [], `${name}: what the page paints under the map`);
    for (const panel of panels) assert.equal(overlaps(notice, panel), false, `${name}: the notice covers a panel of the page (${panel.x}, ${panel.y} ${panel.w}x${panel.h})`);
  }
  // From 054: the notice during a match lies between the two orders, which end at 1374, and the footer: the same band, three above
  // the footer, over no control; the orders stay where they are.
  {
    const view = online(snapshots.won, { tab: 'network', room: match(), selectedSquad: 'a1', battleNode: 'center', toast: 'A1拆分出A3。' });
    const notice = feedbackSurfaces(view, 'A1拆分出A3。');
    assert.deepEqual([notice.x, notice.y, notice.w, notice.h], [32, 1377, 716, 62], 'during a match: the band of the notice, three above the footer');
    for (const [id, control] of view.controls) assert.equal(overlaps(notice, control), false, `during a match: the notice covers ${id}`);
    const order = view.controls.get('battle-move');
    assert.ok(order.y + order.h <= notice.y - 3, `the orders end three above the notice at least (${order.y}+${order.h} against ${notice.y})`);
    // The sweep has this battlefield with its notice: a screen left out of the sweep is seen by no rule that reads the sweep.
    const swept = [...textScreens()].find(([name]) => name === 'network match with a notice');
    assert.ok(swept, 'the sweep has a battlefield with a notice');
    assert.deepEqual(feedbackSurfaces(swept[1], 'A1拆分出A3。'), notice, 'and it is this one');
  }
  // From 054: the band of the network reminder takes 1320 to 1440, and the card of a finished match, drawn to 1354, lay under it for
  // its last 34 units. With the reminder shown the card is 42 shorter and its three parts ten higher: it ends eight above the band,
  // no notice is drawn, and the band covers no control; without the reminder the card is as it was.
  const cards = view => paintedUnderTheMap(view).map(card => [card.x, card.y, card.w, card.h]);
  for (const [name, room] of [['won', match({ phase: 'ended', battle: finished })], ['lost', match({ side: 'b', phase: 'ended', battle: finished })]]) {
    const view = online(snapshots.won, { tab: 'network', room, netError: MESSAGES.netError });
    const band = view.rectangles.find(box => box.layer === 'NetworkError' && box.h === 120);
    assert.ok(band, `${name}: the band of the reminder is drawn`);
    assert.equal(view.texts.some(box => box.layer === 'Notice'), false, `${name}: no notice under the reminder`);
    assert.deepEqual(cards(view), [[24, 1044, 732, 268]], `${name}: the card, 42 shorter`);
    const [card] = paintedUnderTheMap(view);
    assert.ok(card.y + card.h <= band.y - 8, `${name}: the card ends eight above the band at least (${card.y + card.h} against ${band.y})`);
    const title = view.texts.find(box => box.layer === 'Page' && /^(此战平局|此战告捷|整军再来)$/.test(box.value));
    const reason = view.texts.find(box => box.layer === 'Page' && box.value.endsWith('原统一档案与物资没有被消耗。'));
    for (const part of [title, reason, view.controls.get('room-leave')]) assert.ok(part && inside(part, card), `${name}: the card holds its title, its reason and its button`);
    for (const [id, control] of view.controls) if (id !== 'network-retry') assert.equal(overlaps(band, control), false, `${name}: the band covers ${id}`);
    view.ctx.netError = ''; view.draw();
    assert.deepEqual(cards(view), [[24, 1044, 732, 310]], `${name}: without the reminder the card is as it was`);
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
  // A room that has no result to show says why.
  const interrupted = online(snapshots.won, { tab: 'network', room: { code: 'QINGHE', side: 'a', phase: 'ended', players: room('a').players, battle: null, reason: 'server restart' } });
  // The server's own reason for a room it lost already says that the match was interrupted: not twice.
  assert.equal(interrupted.texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 470).value, '服务器重启，对局已中断\n没有可恢复的终局记录，不自动授予胜利。');
  // From 057: a room the server did not lose and that has neither a battle nor a result never began a match (server.test.mjs asks it
  // of the server), and the page says so: until 056 it spoke of a match cut short to a player whose room had ended while they waited
  // in it alone. The rule reads the sentence at its place and any word of a match cut short on the page, and is asked of itself first,
  // on the room lost in a restart, which is a match cut short: the page cannot know whether a match had begun in it, and keeps that
  // sentence. The two reasons the server ends such a room by are said of the room; one the page does not know is shown as it is.
  const endedBeforeAMatch = view => [
    ...view.texts.filter(box => box.layer === 'Page' && box.x === 48 && box.y === 470).map(box => box.value),
    ...view.texts.filter(box => /对局已中断|对局中止|没有可恢复的终局记录|自动授予胜利/.test(String(box.value))).map(box => `of a match: ${box.value}`)];
  const ofAMatchCutShort = ['服务器重启，对局已中断\n没有可恢复的终局记录，不自动授予胜利。', 'of a match: 服务器重启，对局已中断\n没有可恢复的终局记录，不自动授予胜利。'];
  assert.deepEqual(endedBeforeAMatch(interrupted), ofAMatchCutShort, 'the rule of a room that ended before a match finds the room lost in a restart');
  const endedRoom = reason => ({ code: 'QINGHE', side: 'a', phase: 'ended', players: room('a').players, battle: null, ...(reason ? { reason } : {}) });
  // The scenarios of the text report give both rooms: the one that ended before a match — its one button, and none to make a room —,
  // and the match lost in a restart.
  const beforeAMatch = [...textScreens()].find(([name]) => name === 'network room ended before a match');
  assert.ok(beforeAMatch, 'the screen of a room that ended before a match is given');
  assert.deepEqual(endedBeforeAMatch(beforeAMatch[1]), ['房间已结束：双方都断开了连接\n没有开过对局，不判胜负。']);
  assert.ok(beforeAMatch[1].controls.has('room-leave') && !beforeAMatch[1].controls.has('room-create'), 'the room that ended before a match has its one button, and none to make a room');
  const lostInARestart = [...textScreens()].find(([name]) => name === 'network interrupted match');
  assert.ok(lostInARestart, 'the screen of the match lost in a restart is given');
  assert.deepEqual(endedBeforeAMatch(lostInARestart[1]), ofAMatchCutShort);
  for (const [reason, first] of [['both-disconnected', '房间已结束：双方都断开了连接'], ['disconnect', '房间已结束：一方断线超过了宽限时间'],
    ['interrupted', '房间已结束：interrupted'], ['', '房间已结束：服务器会话结束']]) {
    const panel = online(snapshots.won, { tab: 'network', room: endedRoom(reason) });
    assert.deepEqual(endedBeforeAMatch(panel), [`${first}\n没有开过对局，不判胜负。`], `${reason}: said once, and not as a match`);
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
    assert.ok(view.texts.some(box => unbroken(box.value) === view.ctx.saveError), `${tab}: the save error itself is shown`);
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
  // From 055 one text is drawn under its size on purpose: the reminder of the full library in the panel of orders, 25 written and 23 drawn, in
  // the three lines the page makes of its clauses — at 25 and 24 no three lines fit the box of 470, and at 26 the engine broke the sentence
  // “本机联机身份容量已满，暂不能创建新身” / “份。已有身份请保留原浏览器数据后连” / “接。也可返回家园进行本地练习。” (read on the 054 build).
      // From 056 its screen is not named by its number: the sentences are read from the sources of the page and of the client, and their order moves with them.
  const onPurpose = entry => [entry.declared, entry.rendered, entry.w, entry.h, entry.where.length, entry.where[0]?.startsWith('network reminder in the orders panel ')].join(' ') === '25 23 470 112 1 true'
    && unbroken(entry.value) === '本机联机身份容量已满，暂不能创建新身份。已有身份请保留原浏览器数据后连接。也可返回家园进行本地练习。';
  assert.deepEqual(report.shrunk.filter(entry => !onPurpose(entry)).map(describe), [], 'text that the engine would shrink below its declared size');
  assert.deepEqual(report.shrunk.map(entry => entry.font), FONTS.map(([font]) => font), 'and the one drawn under its size on purpose is read in each font');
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
  // From 059: the engine centres a line by its advance, and the full-width mark at the end of each line of the three other texts
  // keeps its ink in the left third of its em — their ink stood 16 to 19 design units left of the title's and of the button's (read
  // on the 058 build at the four sizes too small for the sheet). Their boxes are moved right by three tenths of their size, and
  // stay inside the sheet; the title, which ends with an ideograph, is centred on the sheet.
  const endsWithAMark = line => /[，。；]$/.test(line);
  assert.deepEqual(words.filter(box => box.value.split('\n').every(endsWithAMark)), words.slice(1), 'the three texts under the title end their lines with marks, the title does not');
  for (const [name, box] of words.entries()) {
    const marks = box.value.split('\n').every(endsWithAMark);
    assert.deepEqual([box.align, box.x + box.w / 2 - WIDTH / 2], ['center', marks ? Math.round(box.size * 0.3) : 0], `“${box.value.slice(0, 8)}” is centred${marks ? ' on its ink' : ''}`);
    assert.ok(box.x >= 0 && box.x + box.w <= WIDTH, `“${box.value.slice(0, 8)}” is inside the sheet (${name})`);
  }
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
      // From 056: the sentence of a pending command, a name of the client that the page's poll shows: a stand-in here, as the rule is run apart from the page.
      PENDING_REMINDER,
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
      // From 056: a command whose result is not known stays pending: the page shows the client's one sentence of it — the sentence the client throws too, where a
      // new command is asked for while one is pending (the tests of the client read that) —, and takes it away once nothing is pending. Until 055 they were two.
      const pending = page(); pending.hasPending = true; ask.call(pending, 0); await settle();
      assert.deepEqual([pending.netError, pending.drawn], [PENDING_REMINDER, 1], 'the sentence of a pending command is the client\'s, and the page is drawn with it');
      pending.hasPending = false; ask.call(pending, 1000); await settle(); assert.equal(pending.netError, '', 'and it goes once nothing is pending');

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
  // From 050: an amount pushed off the word that measures it — a line ending with one of these words and no amount,
  // the digits of the amount at the start of the next —, as the engine drew the note of the home card with four
  // resources short on the 049 build ("… 可采0，缺" / "2000。…"). A word cut in two ("来源不" / "足") is not seen: the
  // engine breaks between any two characters, and no list of words tells where a word ends.
  ...lines.flatMap((line, i) => i < lines.length - 1 && /(?:缺|库存|可采|战力|损失|上限|现有)$/.test(line) && /^\d/.test(lines[i + 1]) ? [`an amount off its measure between “${line}” and “${lines[i + 1]}”`] : []),
  // From 054: an amount left at the end of a line with the word that follows it on the next — the engine takes a run of digits for one
  // word and the character after it for another, so it drew “创建或加入6” / “位码房间，…”, “完成42” / “点，…” and “占1” / “军额，…” (read on
  // the 052 build's pictures). Read where a line ends with a digit and the next begins with an ideograph: what follows an amount is its
  // measure or the word it belongs to. A letter after it (a squad's name) is not read.
  ...lines.flatMap((line, i) => i < lines.length - 1 && /\d$/.test(line) && /^[一-鿿]/.test(lines[i + 1]) ? [`an amount off what follows between “${line}” and “${lines[i + 1]}”`] : []),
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
  // From 050: an amount pushed off the word that measures it, as the 049 build drew the note of the home card; and nothing
  // where the amount stays with its word or where no digits follow.
  assert.deepEqual([faultsOf(['一二三四五六七八九铁锭来源不足，库存0、可采0，缺', '2000。'], 22), faultsOf(['一二三四五六缺3750、', '石料缺3000；'], 22), faultsOf(['库存', '可采'], 22)],
    [['ends with “2000。”', 'an amount off its measure between “一二三四五六七八九铁锭来源不足，库存0、可采0，缺” and “2000。”'], [], []],
    'an amount off its measure between two lines (and the amount alone on the last: two findings), and not where the amount stays with its word or no digits follow');
  assert.deepEqual(wrappedLines('一二三四五6', 10, 52), ['一二三四五', '6'], 'a run of digits is one word: it goes to the next line whole, and alone');
  // From 054: an amount at the end of a line, the word after it below; and nothing where the amount begins the line with its word, where a
  // letter or a sign follows it, or where the amount stands alone at the end of a sentence.
  assert.deepEqual([faultsOf(['一二三四五六七八九十十一十二十三十四创建或加入6', '位码房间，双方准备开战。'], 39), faultsOf(['一二三四五六七八九十十一十二十三十四完成42', '点，再用自己的远征档案参战。'], 27),
    faultsOf(['一二三四五无驻军日耗，占1', '军额，城防额外战力30。'], 22), faultsOf(['一二三四五六七八九十', '6位码房间。'], 39), faultsOf(['一二三四五六78', '·粮食'], 24), faultsOf(['一二三四五六78', '90。粮食'], 24)],
    [['an amount off what follows between “一二三四五六七八九十十一十二十三十四创建或加入6” and “位码房间，双方准备开战。”'],
      ['an amount off what follows between “一二三四五六七八九十十一十二十三十四完成42” and “点，再用自己的远征档案参战。”'],
      ['an amount off what follows between “一二三四五无驻军日耗，占1” and “军额，城防额外战力30。”'], [], [], ['broken between “一二三四五六78” and “90。粮食”']],
    'an amount off what follows: seen where an ideograph follows it; not where the amount begins its line with its word or a sign follows it; and an amount broken at its run is the other rule’s');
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
  assert.deepEqual([lastOf(help(1, 0)), lastOf(help(2, 1)), lastOf(help(1, 1))], ['已解锁兵种和足额物资。', '战损只影响远征副本，不扣原档。', '粮铁储量有限。灰色地点未侦察。'], 'three pages of the battlefield rules end with a whole phrase');
  // The third page begins "点「编队 / 补兵」：": Noto Sans SC sets 」 at half width before ：, so one character more
  // stays on each of its lines; Arial's Chinese sets both whole. The engine broke them so on the 045 build.
  // From 063 the page breaks the tips itself, after marks, so both fonts end alike.
  assert.equal(lastOf(help(1, 0), FONTS[1][1]), '已解锁兵种和足额物资。', 'in Arial');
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
  // The capital's description (assets/Rules.ts), in the header of a region: two lines at 20 in 266 from 054, the second beginning
  // with “防增10%；…” — “城防” cut in two —; from 060 three lines of the page's own (read in the test of the regions' descriptions).
  const capital = name => screens.find(([screen]) => screen === name)[1].texts.find(box => box.value.startsWith('玄京重防：'));
  for (const name of ['world before the capital', 'world distant capital']) {
    assert.equal(capital(name).value, '玄京重防：银税征收更快，\n城防增10%；\n须占全部42点。');
    for (const read of READINGS) {
      const [, widths] = read, box = capital(name), size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
      assert.deepEqual([size, box.value.split('\n').map(line => wrappedLines(line, size, box.w, widths))], [20, box.value.split('\n').map(line => [line])], `${name} (in ${reading(read)})`);
    }
  }
  const wasCapital = '玄京重防：银税征收更快，城防提高10%；须占全部42点。';
  assert.ok(266 - lineWidth(wrappedLines(wasCapital, 20, 266)[1], 20) < 4, 'as it was, the second line ran within a fifth of an em of the width of the box');
  assert.deepEqual(wrappedLines(wasCapital, 20, 266, scaled(FONTS[0][1], 1.06)), ['玄京重防：银税征收更快，城', '防提高10%；须占全部42', '点。'], 'and left “点。” alone as soon as its Latin part was six percent wider');
  const note = screens.find(([name]) => name === 'home when unified')[1].texts.find(box => box.layer === 'Page' && box.y === 1190 && box.h === 114);
  assert.equal(note.value, '四十二地已统一，经济已冻结；请到档案页查看成果与出征配置。');
  assert.equal(lastOf(note), note.value, 'what the home card says of a unified land is one line');
  // Every sentence the page writes in a notice of its own is drawn among the long notices: the scenarios read
  // them from the page's source, so that no copy of a sentence could differ from the page's. From 055 the notice is
  // broken by the page, so the text is read as its sentence.
  const pageSource = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const own = [...pageSource.matchAll(/this\.notice\(([^;]*?)\);/g)].flatMap(([, argument]) => [...argument.matchAll(/'([^']*)'/g)].map(([, text]) => text));
  assert.equal(own.length, 5, 'the page writes five sentences of its own into a notice');
  const drawn = screens.filter(([name]) => name === 'world long notice').map(([, view]) => view.texts.find(box => box.layer === 'Notice'));
  assert.deepEqual(own.filter(text => !drawn.some(box => unbroken(box.value) === text)), [], 'each of them is drawn');
  assert.ok(drawn.some(box => unbroken(box.value) === '已连接本机权威服务器；这是独立成长战役，本地档案不兑换。'), 'among them the notice of a first connection');
  assert.equal(wrappedLines('已连接本机权威服务器；这是独立成长战役，本地档案不上传兑换。', 23, 684).at(-1), '换。', 'as it was, it ended with one character');
  // Every sentence the network reminder can show — the page's own and the network client's — is drawn in the
  // band as the page draws it: beside the retry, 25 written and 26 drawn, three lines at the most.
  // From 054: the sentences in the band alone — the scenarios draw them in the orders panel and on the archive editor too.
  const reminders = screens.filter(([name]) => /^network reminder \d+$/.test(name)).map(([, view]) => view.texts.find(box => box.layer === 'NetworkError'));
  assert.equal(reminders.length, 30, 'thirty sentences: five the page gives, twenty-four the network client throws, and the one sentence of a pending command that both share (from 056)');
  const reminded = online(snapshots.firstRegion, { tab: 'home', netError: MESSAGES.netError });
  const band = reminded.texts.find(box => box.layer === 'NetworkError');
  assert.equal(band.w, 508); assert.equal(band.size, 25); assert.equal(band.lineHeight, 35);
  const retry = reminded.controls.get('network-retry');
  assert.ok(band.x + band.w <= retry.x && retry.x + retry.w <= 760, `the reminder ends at ${band.x + band.w}, the retry runs from ${retry.x} to ${retry.x + retry.w}`);
  assert.deepEqual([retry.x, retry.w], [556, 204], 'from 054: the retry closes the band');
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

test('every region’s description is drawn in lines of its own that keep its words whole, and a region that is ours says so', () => {
  // The six descriptions (assets/Rules.ts) are drawn in the header of the map, 266 wide and 86 high, written at 20. From 046 to 059
  // they were left to the engine, which takes thirteen characters to a line whatever they are: on the 058 build the first region's
  // read “云谷开疆：先修农田，整军剿” / “匪，拿下州城打开东路。”, the third's “苍山重关：石铁丰富；骑兵减” / “20%，…”, the
  // fifth's “…粮木采集更快；弓” / “手提高20%…”, the capital's “…银税征收更快，城” / “防增10%；…”. From 060 the page writes the
  // lines out (regionLines), broken after a mark; they are read here against the sentence of the rules, character for character.
  // From 064: on a backing of paper, in a box as high as its lines (drawn at 20; one line or two in a box of 86 were drawn at 21).
  const page = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const table = /private regionLines\(region: number\): string\[\] \{\n    return \[([\s\S]*?)\n    \]\[region\];\n  \}/.exec(page);
  assert.ok(table, 'the page writes the lines of the descriptions out');
  const notes = [...table[1].matchAll(/\[([^\]]*)\]/g)].map(([, row]) => [...row.matchAll(/'([^']*)'/g)].map(([, line]) => line));
  assert.deepEqual(notes.map(lines => lines.join('')), rules.REGIONS.map(region => region.description), 'the lines make the sentence of the rules, character for character');
  assert.ok(notes.every(lines => lines.length === 2 || lines.length === 3), 'two lines or three');
  const screens = [...textScreens()];
  const described = (view, name) => view.texts.find(box => box.layer === 'Page' && box.x === 44 && box.y === 552) ?? assert.fail(`${name}: the description of the region is drawn in the box of the map`);
  // The six descriptions where their regions are not ours yet: the first on the map of the first day, the others on the maps of a
  // campaign that has taken the first region only.
  for (const [region, state] of rules.REGIONS.map((_, region) => [region, region ? snapshots.firstRegion : snapshots.start])) {
    const name = `the map of ${rules.REGIONS[region].name}, not yet ours`;
    const box = described(screen(state, { tab: 'world', region }), name);
    assert.deepEqual([box.value.split('\n'), box.color, box.w, box.h, box.size], [notes[region], '#deep', 266, notes[region].length * 28, 20], `${name}: the lines of the region in the box of the map`);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths), lines = box.value.split('\n');
      assert.deepEqual([size, lines.map(line => wrappedLines(line, size, box.w, widths))], [20, lines.map(line => [line])], `${name}: each line as the page wrote it, at 20 (in ${reading(read)})`);
      // Every line is made of characters a full em wide in both fonts, so what it leaves of the box it leaves in every reading: at
      // least half an em (the widest is “赤水沃野：粮税收集更快，”, twelve em at the 20 it is drawn at).
      for (const line of lines) assert.ok(lineWidth(line, size, widths) <= box.w - size / 2, `${name}: “${line}” leaves the box half an em (in ${reading(read)})`);
    }
  }
  // From 060: a region every place of which is ours no longer tells what is to be done there, and a land unified no longer says the
  // capital asks for all forty-two: “拿下州城打开东路” stood over the first region's seven places taken, and “须占全部42点” over
  // the land unified (read on the 058 build's pictures).
  const said = (state, region, name) => described(screen(state, { tab: 'world', region }), name).value;
  assert.equal(said(snapshots.firstRegion, 0, 'the first region, every place taken'), '青岚州已全境归附。', 'a region every place of which is ours');
  assert.equal(said(snapshots.beforeFinal, 5, 'the capital, one place short of the land'), notes[5].join('\n'), 'the capital keeps its description while a place of it is not ours');
  assert.deepEqual(['world third region', 'world fifth region'].map(name => described(screens.find(([screen]) => screen === name)[1], name).value), ['朔原州已全境归附。', '云泽州已全境归附。'], 'among the screens of the scenarios');
  const unified = described(screens.find(([screen]) => screen === 'world when unified')[1], 'the land unified');
  assert.deepEqual([unified.value, unified.color, unified.w, unified.h, unified.size], ['四十二城已归一统。', '#deep', 266, 28, 20]);
  // From 064: one line in a box of one, drawn at its size (in a box of three the engine drew it one above).
  for (const read of READINGS) {
    const size = drawnSize(unified.value, unified.w, unified.h, unified.size, unified.lineHeight, read[1]);
    assert.deepEqual([size, wrappedLines(unified.value, size, unified.w, read[1])], [20, [unified.value]], `the land unified: one line, drawn at 20 (in ${reading(read)})`);
  }
  // As it was before 046, in the font the game is played in.
  const wasFourth = '苍山重关：石铁采集更快；骑兵减弱20%，器械攻坚提高15%。';
  assert.deepEqual(wrappedLines(wasFourth, 20, 266), ['苍山重关：石铁采集更快；骑', '兵减弱20%，器械攻坚提高', '15%。'], 'the fourth region’s description took three lines, the last “15%。”');
  assert.deepEqual(faultsOf(wrappedLines(wasFourth, 20, 266), 20), ['ends with “15%。”'], 'and the rule reads it');
  assert.deepEqual([drawnSize(wasFourth, 266, 86, 20, 28), Math.round(lineWidth(withoutClosing('15%。'), 20) * 100) / 100, wordCount(withoutClosing('15%。'))], [20, 22.2, 1],
    'drawn at 20; “15%。” is one word, and under two em once its closing marks are gone');
});

test('no flag of a map stands under a name tag', () => {
  // From 060: the tents of a map flew their flag at the height of every other flag, 55 from the foot of the pole; two of the four —
  // the same two in every region — had their pennant begin 15 and 13 units above the lower edge of the name tag of the place in the
  // row over them, and a sliver of red showed under the tag (read on the 058 build's pictures). They fly 34 now: the pennant begins
  // 6 and 8 units under that edge (one tent, one tag each) and still stands clear of the tent beside it. (This comment said 2 units
  // when 060 was made; read again with the harness when 060 was closed — pennants-before-after.txt in its evidence. From 061.)
  const maps = [...textScreens()].filter(([, view]) => view.rectangles.some(rect => rect.layer === 'Page' && rect.w === 146 && rect.h === 50 && rect.fill === '#paper'));
  assert.ok(maps.length >= 10, `${maps.length} maps are among the screens`);
  for (const [name, view] of maps) {
    const tags = view.rectangles.filter(rect => rect.layer === 'Page' && rect.w === 146 && rect.h === 50 && rect.fill === '#paper');
    const pennants = view.polygons.filter(poly => poly.layer === 'Page' && (poly.fill === '#red' || poly.fill === '#owned') && poly.w === 28 && poly.h === 23);
    assert.deepEqual([tags.length, pennants.length], [7, 4], `${name}: seven places, four tents`);
    for (const pennant of pennants) for (const tag of tags) {
      assert.ok(!overlaps(pennant, tag), `${name}: a flag at (${pennant.x}, ${pennant.y}) stands under the name tag at (${tag.x}, ${tag.y})`);
    }
    // The pole still stands on the tent's ground and the pennant is above the foot of the tent.
    for (const pennant of pennants) {
      const pole = view.lines.find(line => line.layer === 'Page' && line.w === 3 && line.x <= pennant.x && line.x + line.w >= pennant.x && line.y <= pennant.y && line.y + line.h >= pennant.y + pennant.h);
      assert.ok(pole && pole.h >= 30, `${name}: the pole of the flag at (${pennant.x}, ${pennant.y}) is ${pole?.h.toFixed(0)} high`);
    }
  }
});

test('the castle of a lost report is the enemy’s', () => {
  // From 060: the picture of the report was drawn as ours whichever way the battle went — roofs and flag green under “暂退整军”
  // (read on the 058 build's picture). Roofs and flag take the colour of the side that holds the castle.
  const reports = campaignDialogViews();
  const drawn = name => reports.find(([screen]) => screen === name)[1].polygons.filter(poly => poly.layer === 'Overlay' && (poly.fill === '#owned' || poly.fill === '#red'));
  assert.deepEqual(drawn('defeat report').map(poly => poly.fill), ['#red', '#red', '#red'], 'lost: the enemy’s colours');
  for (const name of ['won report', 'report of the fourth region', 'victory report']) {
    assert.deepEqual(drawn(name).map(poly => poly.fill), ['#owned', '#owned', '#owned'], `${name}: ours`);
  }
});

test('the reasons of a loadout that cannot be saved are in red; what can be saved, and why it is locked, are in ink', () => {
  // From 060: the line of reasons was in ink whether the loadout could be saved or not, like the line that says it can; over the
  // budget the banner and the reasons were drawn as ever and only the button was grey (read on the 058 build's picture). The note of
  // the home card is red when a resource is short; the reasons are too now.
  const setup = archived(), archive = setup.profile.archives[0], ready = setup.profile.loadouts[archive.id];
  const soldiers = { ...ready, army: { ...archive.army }, resources: Object.fromEntries(rules.RESOURCE_KEYS.map(key => [key, 0])) };
  const supplies = { ...ready, army: Object.fromEntries(rules.UNITS.map(unit => [unit.id, 0])), resources: { ...archive.resources } };
  const verdict = view => view.texts.find(box => box.layer === 'Page' && box.x === 36 && box.y === 1156);
  for (const [name, draft] of [['the whole army taken along', soldiers], ['every supply taken along', supplies]]) {
    const box = verdict(screen(snapshots.won, { ...setup, archiveView: 'loadout', draft }));
    assert.deepEqual([box.color, box.value.startsWith('✓')], ['#red', false], `${name}: red, and not a tick`);
  }
  assert.deepEqual([verdict(screen(snapshots.won, { ...setup, archiveView: 'loadout', draft: ready })).color], ['#ink'], 'a loadout that can be saved');
  const locked = [...textScreens()].find(([screen]) => screen === 'archive editor in a prepared room')[1];
  assert.deepEqual([verdict(locked).color, verdict(locked).value], ['#ink', '编队已锁定，请先回房间取消准备'], 'the reason of the lock');
});

test('the heading of the ledger stands over its own column, and the title speaks of unowned places only while there are some', () => {
  // From 060: the heading was one text, left-aligned, its words set apart by spaces: “当前库存” over the empty left of its column
  // and “已开放地点剩余可采” beginning over the stock column, while the numbers of the rows stand where their columns end (read on
  // the 058 build's pictures). And after the land was unified the title still said “（含未占领地点）”.
  const screens = [...textScreens()];
  const ledgers = screens.filter(([name]) => name.startsWith('ledger '));
  assert.equal(ledgers.length, 2, 'the ledger of the home and of one region are among the screens');
  for (const [name, view] of ledgers) {
    const title = view.texts.find(box => box.layer === 'Overlay' && box.value.includes('尚存储量'));
    const heading = view.texts.filter(box => box.layer === 'Overlay' && box.y === title.y - 404 && box.size === 23);
    assert.deepEqual(heading.map(box => [box.value, box.align, box.x, box.w]), [['资源', 'left', 121, 120], ['当前库存', 'right', 249, 170], ['已开放地点剩余可采', 'right', 445, 235]], `${name}: three words, each in the box of its column`);
    for (const [column, x, w] of [[0, 121, 120], [1, 249, 170], [2, 445, 235]]) {
      const cells = view.texts.filter(box => box.layer === 'Overlay' && box.x === x && box.w === w && box.y > heading[0].y && box.y < title.y);
      assert.equal(cells.length, 5, `${name}: five cells in the column of “${heading[column].value}”`);
      for (const cell of cells) assert.equal(cell.align, heading[column].align, `${name}: the cell “${cell.value}” and its heading are set the same way`);
    }
    for (const read of READINGS) {
      for (const box of heading) assert.ok(lineWidth(box.value, box.size, read[1]) <= box.w, `${name}: “${box.value}” is wider than its column (in ${reading(read)})`);
      const [name_of, stock, reserve] = heading.map(box => drawnWidth(box, read[1]));
      assert.ok(name_of.x + name_of.w <= stock.x && stock.x + stock.w <= reserve.x, `${name}: as drawn, the three words stand apart (in ${reading(read)})`);
      assert.ok(stock.x + stock.w <= 419 && reserve.x + reserve.w <= 680, `${name}: as drawn, each heading ends where its numbers end (in ${reading(read)})`);
    }
  }
  const titled = (state, setup) => screen(state, setup).texts.find(box => box.layer === 'Overlay' && box.value.includes('尚存储量')).value;
  assert.equal(titled(snapshots.firstRegion, { modal: 'ledger', ledgerRegion: -1 }), '家园 · 尚存储量（含未占领地点）', 'the home tab while some place is not ours');
  assert.equal(titled(snapshots.firstRegion, { modal: 'ledger', ledgerRegion: 0 }), '青岚州 · 尚存储量', 'a region every place of which is ours');
  assert.equal(titled(snapshots.firstRegion, { modal: 'ledger', ledgerRegion: 1 }), '赤川州 · 尚存储量（含未占领地点）', 'a region with a place not ours');
  assert.equal(titled(snapshots.won, { modal: 'ledger', ledgerRegion: -1 }), '家园 · 尚存储量', 'the home tab once the land is unified');
});

test('once the land is ours, the card of the capital no longer says that every place has to be taken', () => {
  // From 061: “山河帝都，最强城防；占领全部四十二处地点才能统一。” stood on over the card of the capital with “已归附” beside it,
  // at 42 / 42 (read on the 058 build's picture). The map's own sentence was set right in 060; the card says now that the land is ours.
  const capital = rules.SITES.find(site => site.kind === 'capital'), city = rules.SITES.find(site => site.kind === 'city'), first = rules.SITES[0];
  const view = (state, site) => screen(state, { tab: 'world', region: site.region, siteId: site.id }), at = (state, site, y) => view(state, site).texts.find(box => box.layer === 'Page' && box.x === 46 && box.y === y);
  const card = (state, site) => at(state, site, 1014), verdict = (state, site) => at(state, site, 1138);
  assert.match(capital.description, /才能统一/, 'the rules say of the capital that every place has to be taken');
  assert.ok(verdict(snapshots.beforeFinal, capital).value.endsWith(capital.description), 'the capital not ours, its road open: what the rules say of it');
  assert.equal(card(snapshots.beforeFinal, capital), undefined, 'a place not ours has no card of that kind');
  const after = card(snapshots.won, capital);
  assert.deepEqual([after.value, after.color, after.size, after.w, after.h], ['山河帝都，天下之都；六州四十二地已归一统。', '#muted', 22, 688, 40], 'the land ours: a line of its own');
  for (const read of READINGS) assert.deepEqual([lineWidth(after.value, after.size, read[1]) <= after.w, wrappedLines(after.value, after.size, after.w, read[1])], [true, [after.value]], `one line (in ${reading(read)})`);
  // Every other place keeps what the rules say of it, ours or not.
  assert.deepEqual([snapshots.firstRegion, snapshots.won].map(state => card(state, first).value), [first.description, first.description], 'a place of the first region');
  assert.equal(card(snapshots.won, city).value, city.description, 'a city');
});

test('the confirmation of a rewind tells its two sentences whole, a line each', () => {
  // From 061: the text was left to the engine at 26, which filled its first line to “… 治安与战报全部撤” and began the second with
  // “回。不能保留 …” (read on the 058 build's picture). At 26 the first sentence is 24 em, four more than the 620 of the box; at 25
  // both sentences are lines — made by atMarks after the end of the first. The box is made two lines high (70, as the subtitle of a
  // dialog): in one of three lines (110) the engine draws a text of two lines one size above what it is written at — 25 at 26 — and
  // breaks its first line there; so it was when this was first made, and the rule of wrapped text said so.
  const TOLD = ['此后建设、军队、库存、矿藏、治安与战报全部撤回。', '不能保留后续战利品，也不会额外发放资源。'], WHOLE = TOLD.join('');
  const boxOf = (state, h) => screen(state, { modal: 'rewind' }).texts.find(box => box.layer === 'Overlay' && box.x === 80 && box.w === 620 && box.h === h);
  assert.equal(boxOf(snapshots.start, 110), undefined, 'no text of three lines there any more');
  const boxes = ['start', 'firstRegion', 'beforeFinal', 'won'].map(name => boxOf(snapshots[name], 70));
  assert.ok(boxes.every(Boolean), 'the text of the confirmation in its box, 620 wide and 70 high');
  for (const box of boxes) {
    assert.deepEqual([box.value.split('\n'), box.size, box.color, box.y, box.lineHeight], [TOLD, 25, '#ink', (HEIGHT - 668) / 2 + 206, 35], 'a sentence to a line, written at 25 in a box of two lines');
    assert.equal(box.y + box.h / 2, (HEIGHT - 668) / 2 + 241, 'the middle of the box where the middle of the old one was');
    for (const read of READINGS) {
      assert.deepEqual(wrappedLines(box.value, 25, 620, read[1]), TOLD, `each line whole at 25 (in ${reading(read)})`);
      assert.equal(drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, read[1]), 25, `drawn at 25 (in ${reading(read)})`);
      assert.ok(lineWidth(TOLD[0], 26, read[1]) > 620 && lineWidth(TOLD[0], 25, read[1]) <= 620 && lineWidth(TOLD[1], 26, read[1]) <= 620, `why not 26: the first sentence is more than a line there (in ${reading(read)})`);
      // Why not the box of three lines: there it is drawn at 26, its first line broken by the filling.
      assert.equal(drawnSize(box.value, 620, 110, 25, lineHeightOf(25, 110), read[1]), 26, `in a box of 110 the engine draws it at 26 (in ${reading(read)})`);
      assert.deepEqual(wrappedLines(box.value, 26, 620, read[1]), ['此后建设、军队、库存、矿藏、治安与战报全部撤', '回。', TOLD[1]], `and breaks its first line (in ${reading(read)})`);
    }
  }
  const page = screen(snapshots.start);
  assert.equal(String(page.ctx.atMarks(WHOLE, 25, 620)), TOLD.join('\n'), 'broken by atMarks at 25, after the end of the first sentence');
  assert.equal(String(page.ctx.atMarks(WHOLE, 26, 620)), WHOLE, 'at 26 no mark has room on both sides: left whole');
  assert.deepEqual(wrappedLines(WHOLE, 26, 620), ['此后建设、军队、库存、矿藏、治安与战报全部撤', '回。不能保留后续战利品，也不会额外发放资源。'], 'as the engine alone breaks it at 26: “撤回” in two');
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
      shapes.add(box.value.replace(/[\d,]+/g, '#'));   // from 062: an amount with its separator is one
      const how = `${label}, ${stock}, ${building.id}`;
      for (const read of READINGS) {
        const [, widths] = read, size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths);
        assert.ok(size >= box.size, `${how}: drawn at ${size}, under its ${box.size} (in ${reading(read)})`);
        assert.deepEqual(box.value.split('\n').flatMap(paragraph => faultsOf(wrappedLines(paragraph, size, box.w, widths), size, widths)), [], `${how} (in ${reading(read)})`);
      // A line the page wrote behind the heading of 050 is whole where the engine draws it: the amount stays on the line of its resource.
      if (/来源不足：|库存不足，可采补足：/.test(box.value)) assert.deepEqual(box.value.split('\n').map(line => wrappedLines(line, size, box.w, widths)), box.value.split('\n').map(line => [line]),
        `${how}: every line of the list whole (in ${reading(read)})`);
      }
    }
  }
  assert.ok(shapes.size >= 12, `${shapes.size} shapes of note were read`);
  assert.ok(shapes.has('木材库存不足：需#，现有#，可采#；\n石料库存不足：需#，现有#，可采#；\n银两库存不足：需#，现有#，可采#。'), 'three resources short: a paragraph a resource');
  // From 050 four resources short are two to a line behind one heading (until then one paragraph: on the 049 build the
  // engine cut "… 石料来源不" / "足，库存0 …", "缺" / "2000。" and "银" / "两来源不足", and the reason before the shortage ran into it).
  const LISTED = '来源不足：木材缺#、石料缺#；\n铁锭缺#、银两缺#；\n库存加可采仍不够；未占领储备不计入，可回退检查点。';
  assert.ok(shapes.has(LISTED), 'four resources short even with the reserves: two to a line behind one heading, the hint last');
  assert.ok(shapes.has('需要议事厅#级。\n' + LISTED), 'and with a reason before: the reason has the first line of four');
  const withReason = [...shapes].filter(shape => /^需要议事厅#级。\n来源不足：/.test(shape) && shape.split('\n').length === 4 && (shape.match(/来源不足/g) ?? []).length === 1);
  assert.ok(withReason.some(shape => /^需要议事厅#级。\n来源不足：木材缺#、石料缺#；\n(铁锭|银两)缺#；\n/.test(shape)), 'a reason, three resources short and the hint: four lines, the third resource alone on the third');
  assert.ok([...shapes].some(shape => /^来源不足：[^\n]*\n[^\n]*\n/.test(shape) && shape.split('\n').length === 3), 'four resources short and the hint alone: three lines');
  assert.ok(![...shapes].some(shape => shape.includes('来源不足，')), 'no shortage is left to the engine as one paragraph');
  // The other form of the rules: short in stock alone, where what can be collected makes it up. Four resources and a
  // reason before them were one paragraph too ("… 石料库存不" / "足，需…", "银" / "两库存不足"), found by the rule of 050.
  assert.ok(shapes.has('需要议事厅#级。\n库存不足，可采补足：木材缺#、石料缺#；\n铁锭缺#、银两缺#。'), 'four resources short in stock and a reason before: the reason, then two rows behind one heading');
  assert.ok(![...shapes].some(shape => shape.includes('库存不足，需')), 'no shortage of stock is left to the engine as one paragraph');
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
    // From 051: the picture a home screen or an application list shows for the page, and the web app manifest (read below).
    '  <link rel="apple-touch-icon" href="apple-touch-icon.png"/>',
    '  <link rel="manifest" href="manifest.json"/>',
  ].join('\n');
  const unused = '  <!--<link rel="apple-touch-icon" href=".png" />-->\n  <!--<link rel="apple-touch-icon-precomposed" href=".png" />-->\n';
  assert.deepEqual(engine.match(/<title>.*<\/title>/g), ['<title>Cocos Creator | shanhe</title>'], 'the fixture is the engine page of this project');
  assert.deepEqual(engine.match(/<script[^>]*src="[^"]*"/g), ['<script src="src/polyfills.bundle.js"', '<script src="src/system.bundle.js"', '<script src="src/import-map.json"'], 'the engine page boots through three files and one inline import');
  assert.deepEqual(engine.match(/<link rel="apple-touch-icon[^>]*>/g), ['<link rel="apple-touch-icon" href=".png" />', '<link rel="apple-touch-icon-precomposed" href=".png" />'],
               'the engine page leaves two lines for an icon this project never had, commented out');
  // The two lines are dropped: an icon the page does not have is not named, not even in a comment.
  assert.equal(page, engine.replace('  <title>Cocos Creator | shanhe</title>', head).replace(unused, ''),
               'the page is the engine page with its title line replaced and its two commented icon lines dropped');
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
  // From 051: what a home screen is given. The manifest carries the game's name, the page's own description and theme colour,
  // the colour behind the game, a window of its own (the page already asks iOS for one by a meta tag; Android reads the
  // manifest) and the pictures. It says neither where to start nor a language: the page it was made from is where it starts
  // (an icon made from the online entrance opens there), and whether the page states a language is not decided.
  const manifest = JSON.parse(read('../web-template/web-mobile/manifest.json'));
  assert.deepEqual(manifest, {
    name: '山河起业', short_name: '山河起业', description: '山河起业：从一座村庄起家，经营四十二城直到统一，再带上统一档案与另一位玩家在公共战场上一决高下。',
    display: 'standalone', background_color: '#333333', theme_color: '#333333',
    icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  }, 'the manifest is what the page gives a home screen');
  assert.equal(manifest.description, page.match(/<meta name="description" content="([^"]*)">/)[1], 'the manifest says of the game what the page says');
  assert.equal(manifest.theme_color, page.match(/<meta name="theme-color" content="([^"]*)">/)[1], 'one colour for what surrounds the game, said by the page and by the manifest');
  assert.deepEqual([...page.matchAll(/<link rel="(apple-touch-icon|manifest)" href="([^"]*)"\/>/g)].map(match => [match[1], match[2]]),
                   [['apple-touch-icon', 'apple-touch-icon.png'], ['manifest', 'manifest.json']], 'the page names its home-screen icon and its manifest');
  // Each picture is a PNG of the size its link or the manifest says, read from the file's header (the signature, then the
  // width and the height of the first chunk). That the pictures are what favicon.svg makes is asked of make-icons.py --check,
  // which needs Pillow; this file runs where there is none.
  const pngSize = name => { const bytes = readFileSync(new URL(`../web-template/web-mobile/${name}`, import.meta.url)); return [bytes.subarray(1, 4).toString(), bytes.readUInt32BE(16), bytes.readUInt32BE(20)]; };
  for (const [name, size] of [['apple-touch-icon.png', 180], ...manifest.icons.map(icon => [icon.src, Number(icon.sizes.split('x')[0])])]) {
    assert.deepEqual(pngSize(name), ['PNG', size, size], `${name} is a PNG of ${size} by ${size}`);
  }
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
  assert.deepEqual(text.value.split('\n'), ['木材库存不足：需2,250，现有0，可采6,056；', '石料库存不足：需1,625，现有0，可采5,452；', '银两库存不足：需1,250，现有0，可采7,048。'], 'a paragraph a resource');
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
  assert.equal(['木材', '石料', '铁锭', '银两'].filter(name => text.value.includes(name + '缺')).length, 4, 'every short resource is still named, with the amount it is short');
  assert.equal(text.color, '#red');
  fits(text, 'four resources short even with the reserves');
  // From 050 two to a line behind one heading, the hint last, behind the reason of the hall: four whole lines at the
  // written size. (Three lines, without a reason before them, leave the fourth unused and are drawn one size larger:
  // the test of every shape reads that.)
  assert.match(text.value, /^需要议事厅4级。\n来源不足：木材缺[\d,]+、石料缺[\d,]+；\n铁锭缺[\d,]+、银两缺[\d,]+；\n库存加可采仍不够；未占领储备不计入，可回退检查点。$/, 'four resources short: two to a line behind one heading, the hint last');
  for (const [font, widths] of FONTS) {
    const size = drawnSize(text.value, text.w, text.h, text.size, text.lineHeight, widths);
    assert.deepEqual([size, ...text.value.split('\n').map(line => wrappedLines(line, size, text.w, widths).length)], [22, 1, 1, 1, 1], `four whole lines at the written size (in ${font})`);
  }
  view = page(drained, 'stable');
  text = note(view);
  // From 050 the reason has the first line and the four shortages follow two to a line behind one heading (until then
  // they were one paragraph that the reason ran into, and the engine cut “来源不” / “足” and “缺” / “2000。” on the 049 build).
  assert.deepEqual(text.value.split('\n'), ['需要议事厅3级。', '来源不足：木材缺110、石料缺65；', '铁锭缺45、银两缺75；', '库存加可采仍不够；未占领储备不计入，可回退检查点。'], 'a hall reason, four shortages two to a line, the hint: four lines');
  fits(text, 'a hall reason before four shortages');
  assert.equal(mentions(view, /来源不足/).length, 1);
  for (const [font, widths] of FONTS) {
    const size = drawnSize(text.value, text.w, text.h, text.size, text.lineHeight, widths);
    assert.deepEqual([size, ...text.value.split('\n').map(line => wrappedLines(line, size, text.w, widths).length)], [22, 1, 1, 1, 1], `four whole lines at the written size (in ${font})`);
  }

  // While the crew is busy the work is named beside the title and the note keeps its lines.
  view = page(building, 'lumber');
  assert.equal(besideTitle(view)?.value, '施工中：伐木场 · 剩余 2 日', 'work in progress is named beside the title');
  assert.equal(note(view).value, '木材库存不足：需560，现有59，可采6,056。', 'the shortage of the selected building is still told');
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
    assert.deepEqual([unbroken(box.value), box.size, box.w], [message, 22, 712], `${place}: the band says what the storage said`);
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
  const drawnIn = (message, layer, y) => screens.some(([, view]) => view.texts.some(box => box.layer === layer && unbroken(box.value) === message && box.y === y));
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
    assert.deepEqual([unbroken(box.value), box.size, box.w], [message, 23, 684]);
    for (const read of READINGS) {
      const [, widths] = read, size = drawnSize(message, box.w, box.h, box.size, box.lineHeight, widths);
      assert.ok(size >= box.size, `“${message}”: drawn at ${size} in ${box.w}x${box.h} (in ${reading(read)})`);
    }
  }
  const screens = [...textScreens()];
  for (const message of met.notice) assert.ok(screens.some(([, view]) => view.texts.some(box => box.layer === 'Notice' && unbroken(box.value) === message)), `“${message}” is drawn in the notice among the screens`);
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
  const under = dialogs[names[2]].texts.find(box => box.layer === 'SaveWarning');
  assert.equal(unbroken(under.value), MESSAGES.saveError);
  assert.equal(String(under.value), '本机存储写入失败；战役、统一档案与草案均未提交。\n请勿关闭页面，可重试保存；旧存档未更改，已有备份会保留。', 'from 055 broken by the page after the end of its first sentence');
  assert.deepEqual(wrappedLines(MESSAGES.saveError, 22, 712), ['本机存储写入失败；战役、统一档案与草案均未提交。请勿关闭页面，可', '重试保存；旧存档未更改，已有备份会保留。'], 'as the engine filled it: “可” / “重试保存” cut in two');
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
  // From 054: paragraph by paragraph — the rule reads how the engine wrapped a paragraph; what the page broke itself is no wrap (the
  // first line of the index line ends with its amount, and the second begins a word).
  assert.deepEqual(paragraphs.flatMap(paragraph => faultsOf(wrappedLines(paragraph, size, box.w, widths), size, widths)), [], `${name}: by the rule of wrapped text, paragraph by paragraph (in ${reading(read)})`);
  return lines;
}

test('a sentence the rules write is broken after its mark, whatever its numbers weigh', () => {
  // The engine fills a line to its edge and breaks a Chinese sentence between any two characters. Where the report of
  // a battle breaks then depends on how many digits its strengths and its losses carry — as the 048 build drew the two
  // reports of its campaign run, in the dialog of a report (636 wide, 25):
  // As the rules wrote it until 060 — the strengths without their thousands separator —, as the 048 build drew the two reports:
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

  // The list the home card's note makes of more reasons than its four lines (listedNote, from 050), by itself. Its lines are
  // offered only where each is whole as the engine will draw it — a note that leaves a line of its box unused is drawn one
  // size larger — and where they are no more than the box has lines; otherwise '' is given back and the caller leaves the
  // reasons to the engine. The numbers are those of the note: 22 written, a line of 28, 114 high, 684 wide.
  const grouped = amount => String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',');   // the separator the rules write an amount with (from 062)
  const list = (named, lead = '', hinted = true) => String(page.ctx.listedNote(named, lead, '未占领储备不计入，可回退检查点', hinted, 22, 28, 114, 684));
  const short = (name, amount) => `${name}来源不足：库存0、可采0，缺${grouped(amount)}`, four = [short('木材', 3750), short('石料', 3000), short('铁锭', 2000), short('银两', 2500)];
  assert.equal(list(four), '来源不足：木材缺3,750、石料缺3,000；\n铁锭缺2,000、银两缺2,500；\n库存加可采仍不够；未占领储备不计入，可回退检查点。', 'four resources short and the hint: three lines');
  assert.equal(list(four, '', false), '来源不足：木材缺3,750、石料缺3,000；\n铁锭缺2,000、银两缺2,500。', 'without the hint the last row ends with a full stop');
  assert.equal(list(four, '需要议事厅4级。'), list(four), 'a reason before is counted and measured, and written by the caller');
  // A row that is not whole where three lines are drawn (one size larger) is not offered; whole where four are drawn (the
  // written size) it is. The count of digits is taken from the widths of the font, not written here.
  const row = digits => `来源不足：木材缺${grouped('1'.repeat(digits))}、石料缺${grouped('1'.repeat(digits))}；`;
  let digits = 1;
  while (lineWidth(row(digits), 23, FONTS[0][1]) <= 684) digits++;
  assert.ok(lineWidth(row(digits), 22, FONTS[0][1]) <= 684, `a row of ${digits} digits in each amount: more than a line at 23, a line at 22`);
  const wide = [short('木材', '1'.repeat(digits)), short('石料', '1'.repeat(digits)), short('铁锭', 2000), short('银两', 2500)];
  assert.equal(list(wide), '', 'three lines are drawn at 23: the row would not be whole there, and nothing is offered');
  assert.equal(list(wide, '需要议事厅4级。'), `来源不足：木材缺${grouped('1'.repeat(digits))}、石料缺${grouped('1'.repeat(digits))}；\n铁锭缺2,000、银两缺2,500；\n库存加可采仍不够；未占领储备不计入，可回退检查点。`,
    'four lines are drawn at 22: the same row is whole there, and offered');
  // More lines than the box has are not offered, however narrow they are.
  assert.equal(list([...four, '粮草不足：可征0，缺10'], '需要议事厅4级。'), '', 'a reason, four resources short on two rows, another reason and the hint: five lines');
  assert.equal(list(four, '需要议事厅4级。'), list(four), 'the same without the other reason: four lines');
  assert.equal(list(['粮草不足：可征0，缺10', '工匠不足：现有0、上限5'], '需要议事厅4级。'), '', 'no resource short as the rule knows it: nothing is offered');
  // What the list cannot hold is left to the engine as one paragraph (mergedNote), closed with the marks it carries down.
  const merged = (named, hinted) => String(page.ctx.mergedNote(named, '未占领储备不计入，可回退检查点', hinted));
  assert.equal(merged(['木材来源不足：库存0、可采0，缺3,750', '石料来源不足：库存0、可采0，缺3,000'], true), '木材来源不足，库存0、可采0，缺3,750。石料来源不足，库存0、可采0，缺3,000。\n未占领储备不计入，可回退检查点。',
    'the reasons as one paragraph, closed with full stops and commas, the hint in another');
  assert.equal(merged(['木材库存不足：需40，现有0，可采14,000'], false), '木材库存不足，需40，现有0，可采14,000。', 'and without the hint');
  assert.equal(list(four, '需要议事厅4级。'.repeat(6)), '', 'a reason before too long for a line is measured too: nothing is offered');
  // The other form of the rules: short in stock alone. The amount is what the stock is short of; what can be collected
  // is not said — the heading says it makes it up.
  const stocked = (name, need, have) => `${name}库存不足：需${grouped(need)}，现有${have}，可采14,000`;
  assert.equal(list([stocked('木材', 1400, 400), stocked('石料', 300, 0), stocked('铁锭', 20, 0), stocked('银两', 55, 0)], '需要议事厅4级。', false), '库存不足，可采补足：木材缺1,000、石料缺300；\n铁锭缺20、银两缺55。',
    'four resources short in stock and a reason before: the reason, then two rows behind one heading');
  assert.equal(list([short('木材', 3750), stocked('石料', 300, 0), short('铁锭', 2000), stocked('银两', 55, 0)]),
    '来源不足：木材缺3,750、铁锭缺2,000；\n库存不足，可采补足：石料缺300、银两缺55；\n库存加可采仍不够；未占领储备不计入，可回退检查点。', 'of both kinds: a row a kind, behind the heading of its kind');
  // Every sentence the rules write for a battle — their own words, as assets/Rules.ts writes them —, with every count
  // of digits a campaign reaches: a strength to five digits (23,378 is what a campaign built up by rule actions to
  // the end of its ledger forecasts against the capital), a defense to four, losses to three behind a strength of four
  // digits, and a place of four characters. From 061 the rules write the three amounts with their thousands separator (grouped,
  // in Rules.ts), as the report's own line does: “战力7,128对5,766” under the title, “我军战力 7,128 / 敌军 5,766” under it.
  const source = readFileSync(new URL('../assets/Rules.ts', import.meta.url), 'utf8');
  assert.ok(source.includes("const grouped = (n: number) => String(n).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');"), 'the rules group the digits of an amount by threes, with a comma');
  assert.ok(source.includes("const text = `${won ? '攻克' : '未能攻克'}${site.name}，战力${grouped(estimate.attack)}对${grouped(estimate.defense)}，损失${grouped(losses)}。${won ? '战利品已入库，溢出不保留；请安抚属地。' : '未获得战利品，可休养征兵后再战。'}`"), 'the rules still write the sentence of a battle as it is read here');
  const far = rules.SITES.map(site => site.name).sort((a, b) => b.length - a.length)[0], near = rules.SITES[0].name;
  assert.deepEqual([99, 999, 9999, 23378, 55, 8044, 9, 526].map(grouped), ['99', '999', '9,999', '23,378', '55', '8,044', '9', '526'], 'what the separator makes of every amount read here');
  assert.deepEqual([far.length, near.length, rules.SITES.every(site => site.name.length === 3 || site.name === far)], [4, 3, true], 'places are named with three characters, the capital with four');
  const sentences = [];
  for (const name of [near, far]) for (const victory of [true, false]) for (const attack of [99, 999, 9999, 23378]) for (const defense of [55, 999, 8044]) for (const losses of [9, 99, 526])
    sentences.push(`${victory ? '攻克' : '未能攻克'}${name}，战力${grouped(attack)}对${grouped(defense)}，损失${grouped(losses)}。${victory ? '战利品已入库，溢出不保留；请安抚属地。' : '未获得战利品，可休养征兵后再战。'}`);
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
  // The chronicle shows the last six entries (665 wide, 24; eight until 052). As it was, in the font the game is played in:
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
  // where that has room — 277 of the 288 —, else after the comma that closes the strengths, where the telling with the day
  // in front is more than a line holds: a capital not taken behind a day of three digits by the widest numbers and behind
  // a day of four or five digits, and a place of three characters behind a day of five digits by the widest numbers. The
  // amounts carry their thousands separator from 061; until 060 the first line of six of these was one line.
  // (AT_A_CLAUSE would name them by the counts of their digits.)
  let atAClause = 0;
  // From 052: six entries at a time, the six rows the page draws.
  for (let at = 0; at < entries.length; at += 6) {
    const shown = entries.slice(at, at + 6), drawn = logsOf(shown.map(asWritten));
    assert.equal(drawn.length, 6, `six entries from the ${at}th`);
    // The chronicle reads from the newest.
    for (const [index, text] of drawn.entries()) {
      const entry = shown[5 - index], [first] = text.value.split('\n');
      assert.equal(text.value.replaceAll('\n', ''), asWritten(entry), `the entry of “${asWritten(entry).slice(0, 16)}…”: the same characters`);
      assert.match(first, /[。，；：、！？]$/, `the first line of “${asWritten(entry).slice(0, 16)}…” ends with a mark: “${first.slice(-10)}”`);
      if (text.value !== afterTheTelling(entry)) { atAClause++; assert.equal(first, `第${entry[0]}日 · ${/^(未能攻克.+?，战力[\d,]+对[\d,]+，)/.exec(entry[1])[1]}`, `“${asWritten(entry).slice(0, 20)}…”: broken after the strengths`); }
      // In the fonts as measured, and in each with its Latin part narrower. In one with its Latin part wider by five
      // percent the telling of some of these is a few pixels more than a line holds: the page, which measures with the
      // font it draws in, would break them elsewhere there.
      for (const read of READINGS.filter(([, , by]) => by <= 1)) assertAtMarks(`the entry of “${asWritten(entry).slice(0, 16)}…”`, text, read);
    }
  }
  assert.deepEqual(atAClause, 11, 'eleven entries broken after the strengths: the capital not taken behind a day of three digits (157, by the widest numbers), of four or of five, and a place of three characters behind a day of five digits by the widest numbers');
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
  // From 067: the amounts of a reason carry their thousands separator, and the lines break where they did.
  for (const [name, draft, lines] of [['the whole army taken along', soldiers, ['行军粮草不足，至少需要66粮食。；', '运输重量1,388超过上限800。；出征价值7,149超过上限4,000。']],
    ['every supply taken along', supplies, ['至少选择1名兵员。；运输重量24,065超过上限800。；', '出征价值37,929超过上限4,000。']]]) {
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
  assert.deepEqual([[1, 162], [10, 162], [24, 12345]].map(([count, day]) => asItWas(count, day)), [[19, 1], [18, 1], [18, 1]], 'the first of one archive at 19; the tenth, and the last of twenty-four behind a day of five digits, at 18');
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
      [`第 ${count} / ${count} 份 · 第${day}日统一 · 基础战力 5,497\n上限为调试参数，非正式匹配标准`, 42, 584, 700, 48, 19, 24], `${count} archives, the day ${day}`);
    for (const read of READINGS) assertAtMarks(`the index line with ${count} archives on day ${day}`, line, read);
    // Inside the dark panel as it was, clear of the two tabs below, under the two labels as they were drawn.
    const panel = view.rectangles.find(rect => rect.layer === 'Page' && rect.x === 24 && rect.y === 542);
    assert.deepEqual([panel.w, panel.h, inside(line, panel)], [732, 96, true], 'the panel as it was, the line inside it');
    for (const [id, control] of view.controls) assert.equal(overlaps(line, control), false, `${id} covers the index line`);
    const above = view.texts.filter(box => box.layer === 'Page' && (box.value.startsWith('载重') || box.value.startsWith('军力价值')));
    assert.deepEqual(above.map(box => [box.y, box.h]), [[544, 40], [544, 40]], 'the two labels above it, in a box of 40 (from 054: four up, with the line)');
    for (const box of above) {
      assert.equal(overlaps(box, line), false, `“${box.value}” reaches the index line`);
      for (const read of READINGS) {
        const [, widths] = read;
        assert.equal(drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, widths), drawnSize(box.value, box.w, 44, box.size, lineHeightOf(26, 44), widths), `“${box.value}”: drawn as it was in a box of 44 (in ${reading(read)})`);
      }
    }
  }
});

// From 054: five rules of the page here and a sixth at the end of the file, each asking itself first. The pictures of the 052 build they come from are in
// evidence/online/players-eye-052/ and the report of the reader of them in evidence/online/room-input-053/review-of-052-desktop/.

test('no text a card holds ends within three units of the card’s bottom edge', () => {
  // The rate of every resource card (“+54/日”, “战场库存”) was drawn on the card's last pixel row — the box of the rate ran from 255 to
  // 281 in a card that ends at 276 —, on every screen; and the index line of the loadout banner ended its box two units above the
  // banner's bottom, its foot one pixel row above the edge (both read on the 052 build's pictures at two windows). A text is held by
  // a card when it lies in a filled rectangle of its own layer: within it from side to side, and beginning in it. Its box must end
  // three units above the card's bottom edge at least — for the ink of a last line ends no lower than its box where the engine's line
  // height is at its tightest. Read on every checked screen, dialogs included.
  const CLEAR = 3;
  // Every text a card holds, with how much of the card is left under it. A card is a shape at least 120 by 40: not a stroke, a bar or a mark.
  const heldIn = view => view.rectangles.filter(card => card.w >= 120 && card.h >= 40).flatMap(card => view.texts
    .filter(box => box.value && box.layer === card.layer && box.x >= card.x && box.x + box.w <= card.x + card.w && box.y >= card.y && box.y < card.y + card.h)
    .map(box => ({ card, box, below: card.y + card.h - box.y - box.h })));
  const low = view => heldIn(view).filter(entry => entry.below < CLEAR);
  let screens = 0, held = 0;
  const found = [];
  for (const [name, view] of textScreens()) {
    screens++;
    for (const entry of low(view)) found.push(`${name}: “${String(entry.box.value).slice(0, 24).replaceAll('\n', ' ')}” has ${entry.below} under it in its card (${entry.box.x},${entry.box.y} ${entry.box.w}x${entry.box.h} in ${entry.card.x},${entry.card.y} ${entry.card.w}x${entry.card.h})`);
    held += heldIn(view).length;
  }
  assert.deepEqual(found, []);
  assert.ok(screens > 170 && held > 1000, `${screens} screens, ${held} texts read in cards`);
  // The rule of itself, on the home page of the first day. The five resource cards hold fifteen texts — a name, a number and a rate each —;
  // the first lies three under the card's top and the last three above its bottom.
  const home = screen(snapshots.start), cards = home.rectangles.filter(card => card.layer === 'Page' && card.w === 140 && card.h === 100);
  assert.equal(cards.length, 5, 'five resource cards');
  const inCards = heldIn(home).filter(entry => cards.includes(entry.card));
  assert.equal(inCards.length, 15, 'fifteen texts in the five cards');
  for (const card of cards) {
    const boxes = inCards.filter(entry => entry.card === card).map(entry => entry.box).sort((a, b) => a.y - b.y);
    assert.deepEqual([boxes.map(box => box.y), boxes[0].y - card.y, card.y + card.h - boxes.at(-1).y - boxes.at(-1).h], [[179, 209, 247], 3, 3], `the card at ${card.x}: its name, its number and its rate, three inside it at the top and at the bottom`);
  }
  // The banner of the loadout holds its two labels and its index line; the line ends six above the banner's bottom.
  const editor = screen(snapshots.won, { ...archived(), archiveView: 'loadout' }), banner = editor.rectangles.find(rect => rect.layer === 'Page' && rect.x === 24 && rect.y === 542);
  const inBanner = heldIn(editor).filter(entry => entry.card === banner);
  assert.deepEqual([inBanner.length, Math.min(...inBanner.map(entry => entry.below))], [3, 6], 'two labels and the index line, the last six above the bottom');
  // What the rule reads and what it does not: a text ending two above the bottom is found and one ending three above is not; a text
  // that begins above the card, one wider than the card, one on another layer and one in a shape too small for a card are not held by it.
  // (The page's background is a shape too, and holds every text: held is asked of the one card a text was planted in.)
  const planted = (y, more = {}) => { const view = screen(snapshots.start); view.texts.push({ value: '种上去的一行', x: 40, y, w: 100, h: 20, layer: 'Page', ...more });
    return { view, card: view.rectangles.find(rect => rect.layer === 'Page' && rect.w === 140 && rect.h === 100) }; };
  assert.deepEqual([low(planted(253).view).length, low(planted(254).view).length], [0, 1], 'three above the bottom passes, two above is found');
  const heldBy = ({ view, card }) => heldIn(view).some(entry => entry.box.value === '种上去的一行' && entry.card === card);
  assert.equal(heldBy(planted(250)), true, 'planted in the first card, it is held by it');
  for (const more of [{ y: 166, h: 60 }, { x: 10 }, { layer: 'Notice' }]) assert.equal(heldBy(planted(250, more)), false, `not held by the card: ${JSON.stringify(more)}`);
  const inShape = width => { const view = screen(snapshots.start), shape = { kind: 'rect', x: 40, y: 240, w: width, h: 40, layer: 'Page', order: 99999 };
    view.rectangles.push(shape); view.texts.push({ value: '种在一条里', x: 40, y: 250, w: 100, h: 30, layer: 'Page' });
    return heldIn(view).some(entry => entry.box.value === '种在一条里' && entry.card === shape); };
  assert.deepEqual([inShape(100), inShape(120)], [false, true], 'a shape 100 wide is not a card; one 120 wide is');
});

test('the retry of the network reminder closes its band, and the band’s text stays clear of it', () => {
  // The band of the network reminder on a page — not in the panel of orders, not on the archive views, which give the retry the place
  // of their second action — was a card from 20 to 760 with a retry that ended at 740: twenty units of card stood out to the right of
  // the button and its right edge was 16 short of the row of buttons under it (read on the 052 build's pictures). The retry has the
  // band's top, height and right edge now; the box of the reminder ends twelve before it begins, and its lines fit their box, in every
  // reading; the band stays above the footer and the retry keeps its size.
  const bandOf = view => view.rectangles.find(rect => rect.layer === 'NetworkError' && rect.w === 740 && rect.h === 120);
  const faults = (band, text, retry) => [
    ...(retry.x + retry.w === band.x + band.w ? [] : [`the retry ends at ${retry.x + retry.w}, the band at ${band.x + band.w}`]),
    ...(retry.y === band.y && retry.h === band.h ? [] : [`the retry stands from ${retry.y} to ${retry.y + retry.h}, the band from ${band.y} to ${band.y + band.h}`]),
    ...(text.x + text.w + 12 <= retry.x ? [] : [`the box of the reminder ends ${retry.x - text.x - text.w} before the retry`]),
  ];
  const withBand = [...textScreens()].filter(([, view]) => bandOf(view));
  assert.ok(withBand.length >= 33, `${withBand.length} screens draw the band of the reminder`);
  for (const [name, view] of withBand) {
    const band = bandOf(view), text = view.texts.find(box => box.layer === 'NetworkError'), retry = view.controls.get('network-retry');
    assert.ok(text && retry, `${name}: the reminder and its retry are drawn`);
    assert.deepEqual(faults(band, text, retry), [], `${name}: the retry does not close the band`);
    assert.deepEqual([retry.x, retry.w], [556, 204], `${name}: where the retry stands`);
    assert.ok(band.y + band.h <= FOOTER_TOP && cssSize(retry) >= 44, `${name}: the band above the footer, the retry ${cssSize(retry)} CSS pixels`);
    for (const read of READINGS) {
      const size = drawnSize(text.value, text.w, text.h, text.size, text.lineHeight, read[1]);
      assert.ok(wrappedLines(text.value, size, text.w, read[1]).every(line => lineWidth(line, size, read[1]) <= text.w), `${name}: every line of the reminder in its box (in ${reading(read)})`);
    }
  }
  // In the panel of orders the reminder has its box 470 wide and the retry 126 beside it (from 054: 406 and 190, where the longest
  // sentence of the network client, of fifty characters, took four lines and was shrunk to 23): the box ends twenty before the retry,
  // the retry ends eight inside the panel's card and keeps 44 CSS pixels, and no sentence is shrunk, in either font — from 055 but the one of the
  // full library, drawn at 23 in three lines the page makes of its clauses (the test of the reminder reads it).
  const inPanel = [...textScreens()].filter(([name]) => name.startsWith('network reminder in the orders panel '));
  assert.equal(inPanel.length, 30, 'the thirty sentences in the orders panel');
  for (const [name, view] of inPanel) {
    const text = view.texts.find(box => box.layer === 'NetworkError'), retry = view.controls.get('network-retry');
    assert.ok(text && retry, `${name}: the reminder and its retry are drawn`);
    assert.deepEqual([text.x, text.w, retry.x - text.x - text.w, retry.x + retry.w, cssSize(retry) >= 44], [84, 470, 20, 700, true], `${name}: the box of the reminder, the room left, the retry`);
    for (const [font, widths] of FONTS) assert.ok(renderedSize(text.value, text.w, text.h, text.size, text.lineHeight, widths) >= (String(text.value).startsWith('本机联机身份容量已满') ? 23 : text.size), `${name}: “${text.value.slice(0, 20)}” shrunk in ${font}`);
  }
  // As it was, in a box of 406, that sentence is shrunk to 23 — what the scenarios of 054 found.
  const longest = inPanel.map(([, view]) => view.texts.find(box => box.layer === 'NetworkError')).find(box => box.value.startsWith('本机联机身份容量已满')), sentence = unbroken(longest.value);
  assert.equal(sentence.length, 50, 'the longest sentence of the network client, fifty characters');
  assert.deepEqual([renderedSize(sentence, 406, 112, 25, 35), renderedSize(sentence, 470, 112, 25, 35), wrappedLines(sentence, 26, 470).length], [23, 25, 3], 'shrunk to 23 in 406; three lines at 26 in 470');
  // The rule of itself: the retry as it was (184 wide, ending at 740), the box of the reminder grown to meet the retry, and a retry
  // less high than the band are each found, by what is wrong and nothing else.
  const home = screen(snapshots.firstRegion, { online: true }); home.ctx.netError = MESSAGES.netError; home.draw();
  const [band, text, retry] = [bandOf(home), home.texts.find(box => box.layer === 'NetworkError'), home.controls.get('network-retry')];
  assert.deepEqual([faults(band, text, retry), faults(band, text, { ...retry, w: 184 }), faults(band, { ...text, w: 518 }, retry), faults(band, text, { ...retry, y: retry.y + 2, h: retry.h - 4 })],
    [[], ['the retry ends at 740, the band at 760'], ['the box of the reminder ends 2 before the retry'], [`the retry stands from ${retry.y + 2} to ${retry.y + retry.h - 2}, the band from ${band.y} to ${band.y + band.h}`]],
    'the rule of itself');
  // The sweep has a battlefield with the reminder — there the orders move up for its band —, and it is a match in progress: a screen
  // left out of the sweep, or drawn on another page, is seen by no rule that reads the sweep.
  const swept = [...textScreens()].find(([name]) => name === 'network match with the reminder');
  assert.ok(swept, 'the sweep has a battlefield with the reminder');
  assert.deepEqual([swept[1].ctx.tab, swept[1].ctx.serverView?.room?.phase, Boolean(swept[1].ctx.serverView?.room?.battle), swept[1].ctx.modal], ['network', 'playing', true, ''], 'and it is a match in progress');
});

test('no road runs through the strength under a map place', () => {
  // The roads of the map are drawn first, and the upright roads of each side pass behind the figure of the place above it; the name
  // has a plate of its own and the figure had none, so the road showed between “我” and “45” and over and under them (read on the 052
  // build's pictures). The figure is drawn on a plate the colour of the panel now, as wide as its text and six on either side. What
  // the figure covers is read as the em box of its line — its size, set in the middle of the height of its line: the ink of the bold 22
  // lies in it, four under the top of the line's box and four above its bottom (measured on the same pictures).
  const ROAD = '#b5b59d', PANEL = '#e0e3c9';
  const strength = box => box.layer === 'Page' && /^(我|敌)\d+(\/(我|敌)\d+)?$/.test(box.value);
  const emOf = line => { const drawn = drawnWidth(line); return { x: drawn.x, y: line.y + (line.h - line.size) / 2, w: drawn.w, h: line.size }; };
  // The roads of the map that reach a figure.
  const reaches = (view, line) => view.lines.filter(road => road.layer === 'Page' && road.color === ROAD && road.width === 4 && overlaps(road, emOf(line)));
  // Those of them that no plate covers: a plate is a rectangle of the colour of the panel, drawn after the road and before the figure,
  // holding what the road and the figure share.
  const isPlate = plate => plate.layer === 'Page' && plate.fill === PANEL;
  // What a road and a figure share.
  const shared = (road, em) => ({ x: Math.max(road.x, em.x), y: Math.max(road.y, em.y), ...overlapSize(road, em) });
  const through = (view, line) => { const em = emOf(line); return reaches(view, line).filter(road => !view.rectangles.some(plate => isPlate(plate) && plate.order > road.order && plate.order < line.order && inside(shared(road, em), plate))); };
  let screens = 0, figures = 0, reaching = 0;
  for (const [name, view] of textScreens()) {
    if (!view.controls.has('battle-node:center')) continue;
    screens++;
    for (const line of view.texts.filter(strength)) {
      figures++; reaching += reaches(view, line).length;
      assert.deepEqual(through(view, line).map(road => road.points), [], `${name}: a road shows through “${line.value}”`);
    }
  }
  assert.ok(screens >= 7 && figures >= 10 && reaching >= 8, `${screens} battlefields, ${figures} figures, ${reaching} roads reaching a figure`);
  // The rule of itself, on a field in progress: without the plates under the figures every road that reaches them is found, with
  // them none; and a plate counts only as it is: drawn after the road, and of the colour of the panel.
  const field = online(snapshots.won, { tab: 'network', room: matchFixture()('a'), selectedSquad: 'a1', battleNode: 'center' }), lines = field.texts.filter(strength);
  const under = view => view.rectangles.filter(plate => isPlate(plate) && plate.h === 28);
  const bare = { ...field, rectangles: field.rectangles.filter(plate => !(isPlate(plate) && plate.h === 28)) };
  const early = { ...field, rectangles: field.rectangles.map(plate => isPlate(plate) && plate.h === 28 ? { ...plate, order: 0 } : plate) };
  const paper = { ...field, rectangles: field.rectangles.map(plate => isPlate(plate) && plate.h === 28 ? { ...plate, fill: '#paper' } : plate) };
  const found = view => lines.map(line => through(view, line).length);
  assert.ok(lines.length >= 2 && under(field).length === lines.length, `${lines.length} figures under as many plates`);
  assert.deepEqual(found(field), lines.map(() => 0), 'with the plates no road is found through a figure');
  assert.deepEqual(found(bare), lines.map(line => reaches(field, line).length), 'without them, every road that reaches a figure is');
  assert.ok(found(bare).some(count => count > 0), 'the field has a road through a figure');
  assert.deepEqual([found(early), found(paper)], [found(bare), found(bare)], 'a plate drawn before the roads, or of another colour, hides nothing');
  // Each plate is where its figure is: centred under it, the width of its text and twelve more, one under the top of its line's box.
  for (const line of lines) {
    const plate = under(field).find(rect => rect.x <= line.x + line.w / 2 && rect.x + rect.w >= line.x + line.w / 2);
    assert.ok(plate, `a plate under “${line.value}”`);
    assert.deepEqual([Math.round((plate.x + plate.w / 2 - (line.x + line.w / 2)) * 10) / 10, plate.w, plate.y - line.y, plate.h], [0, Math.ceil(lineWidth(line.value, 22)) + 12, 1, 28], `the plate of “${line.value}”`);
  }
});

test('the retry of the network reminder is green wherever it is drawn', () => {
  // The retry calls the same thing from its five places (retryServer: the command kept is sent again, or the view is asked for
  // anew). In the two archive views it was drawn 'danger' — red, the colour of the attack and of the confirmations that cannot be
  // taken back — and 'primary' in its other three places (read on the 052 build's pictures: (167,73,57) against (50,96,77)); it was
  // written so in 033, where the band's retry was made green in the same patch, and no reason is recorded. One action, one colour.
  // The recorder keeps the style of a button from 054; a plain hit has none.
  const drawn = [...textScreens()].flatMap(([name, view]) => [...view.controls].filter(([id]) => id === 'network-retry').map(([, control]) => [name, control.style]));
  assert.ok(drawn.length >= 66, `${drawn.length} screens draw the retry`);
  assert.deepEqual([...new Set(drawn.map(([, style]) => style))], ['primary'], 'green on every screen that draws it');
  for (const name of ['home netError', 'network reminder 1', 'network reminder in the orders panel 1', 'network match with the reminder', 'network ended match with the reminder',
    'archive summary with the reminder', 'network reminder on the archive editor 1']) {
    assert.ok(drawn.some(([screen, style]) => screen === name && style === 'primary'), `${name}: the retry is drawn green`);
  }
  // The recorder of itself: it keeps the style of every button, tells the styles apart, and gives a plain hit none; and red is for
  // the attack and for the confirmations that cannot be taken back, nowhere else.
  const home = screen(snapshots.firstRegion), reset = screen(snapshots.firstRegion, { modal: 'reset' });
  assert.deepEqual([home.controls.get('next-day').style, home.controls.get('pause').style, home.controls.get('tab:home').style, reset.controls.get('confirm-reset').style],
    ['primary', 'secondary', undefined, 'danger'], 'the recorder keeps the style of a button and tells them apart; a plain hit has none');
  const red = [...new Set([...textScreens()].flatMap(([, view]) => [...view.controls].filter(([, control]) => control.style === 'danger').map(([id]) => id)))].sort();
  assert.deepEqual(red, ['attack', 'confirm-reset', 'confirm-rewind', 'confirm-surrender'], 'the buttons drawn red');
  assert.equal(red.includes('network-retry'), false, 'the retry is not one of them');
});

test('the note of the supplies, the card of an empty archive and the line of the lobby are broken by the page, each line whole', () => {
  // The engine fills a line to the edge of its box and breaks a Chinese sentence between any two characters, so where it breaks
  // depends on how the digits fall. Three texts every player reads were cut inside a word: the note of the supplies inside the
  // term of the game (“所有携带的物资都计入载重与军” / “力价值。”), the card of an empty archive inside “政策” (“…军队、建筑和” /
  // “政策。”) and the line of the lobby inside a word (“…完成后可再” / “次约战。”) — read on the 052 build's pictures. The page
  // breaks them itself, after a mark or before a phrase: the lines are the same in every reading, none is shrunk, and without the
  // page's break the engine's filling ends each of them as it did.
  const screens = [...textScreens()], the = (name, start) => screens.find(([screen]) => screen === name)[1].texts.find(box => String(box.value).startsWith(start));
  const supplies = the('archive editor supplies', '每点一次'), empty = the('archive empty', '拿下最后一个据点后'), lobby = the('network lobby', '双方准备后');
  // [the lines, the page's break as it stands in the text, the line the engine's filling ended with].
  const TEXTS = [
    [supplies, ['每点一次 ±50。', '所有携带的物资都', '计入载重与军力价值。'], '物资都\n计入', '力价值。'],
    // From 064: the hint alone, in a box of two lines — left to the engine's filling, it ends “策。”.
    [empty, ['拿下最后一个据点后，', '自动保存本次资源、军队、建筑和政策。'], '后，\n自动', '策。'],
    [lobby, ['双方准备后锁定档案与配置。', '战损仅作用于远征副本，完成后可再次约战。'], '。\n战损', '次约战。'],
  ];
  for (const [box, lines, cut, ended] of TEXTS) {
    const name = lines[0].slice(0, 6) + '…';
    assert.equal(box.value, lines.join('\n'), `${name}: the text with its breaks`);
    const filled = (text, widths) => wrappedLines(text, drawnSize(text, box.w, box.h, box.size, box.lineHeight, widths), box.w, widths);
    assert.ok(box.value.includes(cut) && box.value.split('\n').length === lines.length, `${name}: the page breaks it once, where the engine did not`);
    for (const read of READINGS) {
      const size = drawnSize(box.value, box.w, box.h, box.size, box.lineHeight, read[1]);
      assert.deepEqual(filled(box.value, read[1]), lines, `${name}: its lines (in ${reading(read)})`);
      assert.ok(size >= box.size && lines.every(line => lineWidth(line, size, read[1]) <= box.w), `${name}: drawn at ${box.size}→${size}, each line in its box (in ${reading(read)})`);
      // Why by hand: with the page's break taken out, the engine's filling ends the text as the pictures of 052 show it.
      assert.equal(filled(box.value.replace(cut, cut.replace('\n', '')), read[1]).at(-1), ended, `${name}: as the engine filled it (in ${reading(read)})`);
    }
  }
});

test('the network reminder is broken by the page in each of its three boxes: after a mark where one has room, else by its clauses', () => {
  // The engine fills a line to the edge of its box and breaks a Chinese sentence between any two characters. On the 052 build's
  // pictures the reminder in its band ended a line inside “同一指令” and “原指令”, two characters and the mark on the next line. From
  // 054 the page gives the reminder to its atMarks in the panel of orders, on the archive views and in the band, at the size the
  // engine draws a wrapped text at there; twelve sentences had no mark with both its sides within a line and were left to the
  // engine, and on the 054 build it drew “无法安全恢复待确认指令；原记录未覆” / “盖，请保留本标签并检查浏览器存储。” in the panel of
  // orders and “本机联机身份容量已满，暂不能创建新身” / “份。已有身份请保留原浏览器数据后连接。” / “也可返回家园进行本地练习。” in
  // the band. From 055 the band and the panel of orders ask the page's reminder(): where atMarks breaks it, so; else by its clauses in
  // two or three lines at 26 — the size two lines are drawn at in a box of 112 —, and where nothing has room at 26, in three lines at
  // 25, 24 and 23. Below 26 only three are given: two made there are drawn above the size they were made at, and a line of them may be
  // broken by the engine's filling. The archive views ask atMarks as before. The rule, in every screen that shows the reminder: the text
  // is what the page makes of its sentence for that box; where the page broke it, its lines are the engine's — a paragraph a line —,
  // every line but the last ends after a mark, four characters at least, and the size is the least the box allows; and where a sentence
  // is left whole though it wraps, no mark has both its sides within a line and its clauses do not fit the box: nothing could be made
  // of it. It is left to the engine's filling, and counted.
  const source = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  assert.deepEqual([...source.matchAll(/this\.reminder\(reminderText, (\d+)\)/g)].map(([, width]) => Number(width)), [470, 508], 'the page asks its reminder of the reminder in the panel of orders and in the band, as it comes to them');
  assert.deepEqual([...source.matchAll(/this\.atMarks\(reminderText, (\d+), (\d+)\)/g)].map(([, size, width]) => [Number(size), Number(width)]), [[21, 708]], 'and its atMarks on the archive views alone');
  const page = screen(snapshots.firstRegion, { online: true }), MARKS = MARK;
  // The marks of a text that have both its sides within a line, as atMarks asks of them: six characters a side at least, and more
  // than two units of room on the narrower side. The first of them, as a place in the text.
  const room = (text, size, width) => [...text].map((_, at) => at).filter(at => at >= 1 && MARKS.includes(text[at]) && !MARKS.includes(text[at + 1] || '')
    && at + 1 >= 6 && text.length - at - 1 >= 6
    && Math.min(width - lineWidth(text.slice(0, at + 1), size, FONTS[0][1]), width - lineWidth(text.slice(at + 1), size, FONTS[0][1])) > 2);
  // The boxes the reminder is drawn in, in the order the page comes to them: [the width, the size the page reads a sentence at when
  // it looks for a mark, the least size it may be drawn at] — in the two narrow boxes three lines of 25 are drawn at 26 where they fit;
  // on the archive views the text is written at 21.
  const BOXES = [[470, 26, 23], [708, 21, 21], [508, 26, 23]], WIDTHS = BOXES.map(([width]) => width), at = width => WIDTHS.indexOf(width);
  // What the rule reads of the text box of the reminder in one of the boxes: what is found, and what became of the sentence.
  const read = (box, where) => {
    const [width, asked, least] = BOXES[where];
    assert.equal(box.w, width, `the box is ${width} wide`);
    const sentence = unbroken(box.value), made = String(width === 708 ? page.ctx.atMarks(sentence, asked, width) : page.ctx.reminder(sentence, width)), own = made.split('\n'), found = [];
    if (String(box.value) !== made) found.push(`drawn “${String(box.value).replaceAll('\n', '⏎')}”, where the page makes “${made.replaceAll('\n', '⏎')}” of it`);
    const size = drawnSize(made, box.w, box.h, box.size, box.lineHeight, FONTS[0][1]), lines = wrappedLines(made, size, box.w, FONTS[0][1]);
    const cut = own.length > 1, wraps = cut || lines.length > 1;
    if (cut) {
      if (lines.join('\n') !== made) found.push(`a line of the page's broken by the engine's filling: “${lines.join(' ⏎ ')}”`);
      if (size < least) found.push(`drawn at ${size}`);
      if (own.slice(0, -1).some(line => !MARKS.includes(line.at(-1)))) found.push(`a line that does not end after a mark: “${own.slice(0, -1).find(line => !MARKS.includes(line.at(-1)))}”`);
      if (own.some(line => [...line].length < 4)) found.push(`a line under four characters: “${own.find(line => [...line].length < 4)}”`);
    }
    if (!cut && wraps) {
      const marks = room(sentence, asked, width);
      if (marks.length) found.push(`left to the engine in ${lines.length} lines, and the mark after “${sentence.slice(0, marks[0] + 1)}” has room`);
      // In the two narrow boxes: by its clauses in two or three lines at 26, or in three at 25, 24 and 23.
      if (width !== 708 && (byItsClauses(sentence, 26, width, 3, 2) || [25, 24, 23].some(size => byItsClauses(sentence, size, width, 3, 3)))) found.push('left to the engine, and its clauses fit the box');
    }
    return { found, cut, wraps, three: cut && own.length === 3, size, made, sentence };
  };
  const screens = [...textScreens()].filter(([name]) => /^network reminder(?: in the orders panel| on the archive editor)? \d+$/.test(name));
  assert.equal(screens.length, 90, 'thirty sentences in three boxes');
  const boxOf = view => view.texts.find(box => box.layer === 'NetworkError');
  // For each box, in the order the page comes to it: broken by the page, whole on one line, left to the engine's filling.
  const tally = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], reads = [[], [], []];
  for (const [name, view] of screens) {
    const box = boxOf(view), where = at(box.w);
    assert.ok(where >= 0, `${name}: the box of the reminder is one of the three`);
    // The screens the three boxes are drawn on: the panel of orders of a battlefield, the archive views, a page of the network.
    const room = view.ctx.serverView?.room;
    assert.deepEqual([view.ctx.tab, Boolean(room?.battle), view.ctx.modal], [['network', true, 'battle-orders'], ['archives', false, ''], ['network', false, '']][where], `${name}: the screen the reminder is drawn on`);
    const what = read(box, where);
    assert.deepEqual(what.found, [], `${name}: the reminder as the page breaks it`);
    tally[where][what.cut ? 0 : what.wraps ? 2 : 1]++;
    reads[where].push({ name, ...what });
  }
  // What becomes of the sentences, read and pinned: in the panel of orders eighteen broken by the page, twelve whole, none left to the
  // engine — from 056 thirty sentences, the two of a pending command being one, and the one gone was broken there —; on the archive views five,
  // twenty-five and none; in the band fifteen, fifteen and none.
  assert.deepEqual(tally, [[18, 12, 0], [5, 25, 0], [15, 15, 0]], 'what becomes of the thirty sentences in each box');
  // The lines the page gives and the size the engine draws them at: [of the broken, those in three lines; the sizes of the broken, least first].
  assert.deepEqual(reads.map(box => [box.filter(what => what.three).length, box.filter(what => what.cut).map(what => what.size).sort((a, b) => a - b)]),
    [[7, [23, ...Array(17).fill(26)]], [0, [...Array(5).fill(21)]], [5, [25, ...Array(14).fill(26)]]],
    'seven sentences in three lines in the panel of orders and five in the band; seventeen and fourteen drawn at 26, the sentence of the full library at 23 and at 25');
  // How the page breaks them, on sentences read among the screens in each box: [the panel of orders, the archive views, the band].
  const madeOf = (sentence, where) => reads[where].find(what => what.sentence === sentence).made;
  const full = '本机联机身份容量已满，暂不能创建新身份。已有身份请保留原浏览器数据后连接。也可返回家园进行本地练习。';
  const LINES = ['本机联机身份容量已满，暂不能创建新身份。', '已有身份请保留原浏览器数据后连接。', '也可返回家园进行本地练习。'], inThree = LINES.join('\n');
  assert.deepEqual([full.length, LINES.map(line => [...line].length)], [50, [20, 17, 13]], 'the sentence of the full library, fifty characters: clauses of eleven, nine, seventeen and thirteen, the first two on one line of twenty');
  assert.deepEqual([0, 1, 2].map(where => madeOf(full, where)), [inThree, `${LINES[0]}\n${LINES[1]}${LINES[2]}`, inThree],
    'in the two narrow boxes no mark has room on either side and no two lines fit: three lines, at 23 in the panel of orders and at 25 in the band; on the archive views atMarks breaks it after its first sentence');
  assert.deepEqual([wrappedLines(full, 26, 508), wrappedLines(full, 26, 470)], [['本机联机身份容量已满，暂不能创建新身', '份。已有身份请保留原浏览器数据后连接。', '也可返回家园进行本地练习。'], ['本机联机身份容量已满，暂不能创建新身', '份。已有身份请保留原浏览器数据后连', '接。也可返回家园进行本地练习。']],
    'as the engine filled the sentence at 26, as the 054 build drew it: “新身” / “份。” in both boxes, “后连” / “接。” in the panel of orders');
  const cut = '连接中断或服务器不可用；不确定的指令已保留，请重试，勿重复开新局。', cutInThree = '连接中断或服务器不可用；\n不确定的指令已保留，\n请重试，勿重复开新局。';
  assert.deepEqual([0, 1, 2].map(where => madeOf(cut, where)), [cutInThree, cut, cutInThree], 'a sentence whose clauses are one to a line — no two of them fit a line at 26 —: three lines at 26');
  assert.equal(byItsClauses(cut, 26, 508, 2, 2), false, 'and no two lines hold them');
  const PACKED = ['服务器暂时无法创建联机身份，', '请稍后重连。', '不要清除原浏览器数据，', '本地练习不会受影响。'], packed = PACKED.join(''), packedInThree = [PACKED[0], PACKED[1] + PACKED[2], PACKED[3]].join('\n');
  assert.deepEqual([packed.length, PACKED.map(clause => [...clause].length)], [41, [14, 6, 11, 10]], 'the sentence of a server that cannot create an identity, forty-one characters in four clauses');
  assert.deepEqual([byItsClauses(packed, 26, 508, 2, 2), byItsClauses(packed, 26, 508, 3, 3)], [false, true], 'no two lines hold its clauses, and three do');
  assert.deepEqual([0, 2].map(where => madeOf(packed, where)), [packedInThree, packedInThree], 'no mark with room on either side in the two narrow boxes: its clauses one, then two, then one, in three lines at 26 in both');
  assert.equal(madeOf(packed, 1), `${PACKED[0]}${PACKED[1]}\n${PACKED[2]}${PACKED[3]}`, 'on the archive views atMarks breaks it after the end of a sentence');
  // The engine's search for the size, as its source reads it (text-processing.ts, _calculateShrinkFont): the largest size, one above the
  // written at most, at which the lines fit the box of 112 with its line height of 35. Three lines that fit at 26 are drawn at 26; the
  // sentence of the full library fits the band at 25 and the panel of orders at 23; two lines at 26.
  assert.deepEqual([
    drawnSize(cutInThree, 508, 112, 25, 35), drawnSize(inThree, 508, 112, 25, 35), drawnSize(inThree, 470, 112, 25, 35),
    drawnSize('同步失败，请检查连接；\n共享战场不暂停。', 508, 112, 25, 35),
  ], [26, 25, 23, 26], "the size the engine draws the page's lines at");
  assert.deepEqual([wrappedLines(inThree, 26, 508).length, MARKS.includes(wrappedLines(inThree, 26, 508)[0].at(-1))], [4, false],
    'at 26 the engine would break the first line the page makes of that sentence and make four — why the page gives it three lines at 25 and at 23 only');
  // Why, below 26, only three lines are given: the engine draws the largest size at which the lines fill the box. Three made at 25 are
  // drawn at 25 — at 26 a line of them does not fit, and four lines do not fill the box —; two made at 25 are drawn at 26, where a
  // line of twenty characters does not fit, and three lines do fill the box: the line is broken there.
  assert.deepEqual([[PACKED[0] + PACKED[1], LINES[1], PACKED[3]].map(line => [...line].length), [PACKED[0] + PACKED[1], LINES[1], PACKED[3]].map(line => lineWidth(line, 25, FONTS[0][1]) <= 506), [PACKED[0] + PACKED[1], LINES[1], PACKED[3]].map(line => lineWidth(line, 26, FONTS[0][1]) <= 508)],
    [[20, 17, 10], [true, true, true], [false, true, true]], 'lines of twenty, seventeen and ten characters: all fit at 25, the first not at 26');
  assert.deepEqual([drawnSize(inThree, 508, 112, 25, 35), wrappedLines(inThree, 26, 508).length, wrappedLines(inThree, 25, 508).join('\n') === inThree],
    [25, 4, true], 'three such lines are drawn at 25, as they were made — at 26 the engine makes four of them, and four do not fill the box —, and whole');
  const twoAt25 = [PACKED[0] + PACKED[1], PACKED[3]].join('\n');
  assert.deepEqual([drawnSize(twoAt25, 508, 112, 25, 35), wrappedLines(twoAt25, 26, 508)], [26, ['服务器暂时无法创建联机身份，请稍后重', '连。', PACKED[3]]],
    'and two are drawn at 26, in three lines: “请稍后重” / “连。” cut in two, two characters and their mark left alone on a line');
  // So below 26 two lines are not made, whatever a sentence's clauses are: two clauses of twenty characters each fit the band at 25, and would
  // be drawn at 26 — where a line of twenty does not fit —; two of eighteen fit the panel of orders at 25, and would be drawn at 26. Of either
  // the page makes nothing, and the engine fills the sentence as it did before. No sentence of the network client is so (none was seen to
  // differ when the page was made to give two lines below 26): asked of the page directly.
  const TWENTY = '一'.repeat(19) + '，' + '一'.repeat(19) + '。', EIGHTEEN = '一'.repeat(17) + '，' + '一'.repeat(17) + '。';
  assert.deepEqual([byItsClauses(TWENTY, 25, 508, 2, 2), byItsClauses(EIGHTEEN, 25, 470, 2, 2), String(page.ctx.reminder(TWENTY, 508)), String(page.ctx.reminder(TWENTY, 470)), String(page.ctx.reminder(EIGHTEEN, 470))],
    [true, true, TWENTY, TWENTY, EIGHTEEN], 'two lines are not made below 26, where the clauses of a sentence would fit at 25: in the band, in the panel of orders');
  // The rule of itself: a sentence the page breaks read as the page draws it is found in nothing; its breaks taken out, it is found; with
  // the page making nothing of any text, a sentence that wraps is found — by its clauses in the band, by its mark on the archive views;
  // the page's lines altered, each is found by what is wrong with it; and the reading of the clauses by itself, on known sentences.
  const boxes = where => screens.filter(([, view]) => boxOf(view).w === WIDTHS[where]).map(([, view]) => boxOf(view));
  const third = boxes(2).find(box => unbroken(box.value) === full), onTheViews = boxes(1).find(box => String(box.value).includes('\n'));
  assert.ok(third && onTheViews, 'the sentence of the full library is drawn in the band, and a sentence the page breaks on the archive views');
  assert.deepEqual([read(third, 2).found, read(onTheViews, 1).found], [[], []], 'as the page draws them: nothing is found');
  assert.deepEqual([read({ ...third, value: full }, 2).found, read({ ...onTheViews, value: unbroken(onTheViews.value) }, 1).found].map(found => [found.length, found[0].startsWith('drawn “')]),
    [[1, true], [1, true]], 'their breaks taken out: each is found, by what the page makes of it');
  const kinds = found => found.map(finding => finding.split(/[“:\d]/)[0]);
  // The page made to give one text, whatever it is asked: what the rule reads of a text box the page is made to draw.
  const withPage = (text, box, where) => {
    const kept = [page.ctx.reminder, page.ctx.atMarks], give = () => text;
    page.ctx.reminder = give; page.ctx.atMarks = give;
    try { return read({ ...box, value: text }, where).found; } finally { [page.ctx.reminder, page.ctx.atMarks] = kept; }
  };
  // With the page making nothing of any text — giving each sentence whole —, a sentence that wraps is found: in the band by its clauses
  // that fit the box, on the archive views by the mark that has room.
  const view = unbroken(onTheViews.value), nothing = [withPage(full, third, 2), withPage(view, onTheViews, 1)];
  assert.deepEqual(nothing.map(found => [found.length, kinds(found)]), [[1, ['left to the engine, and its clauses fit the box']], [1, ['left to the engine in ']]],
    'with the page making nothing of any text, a sentence that wraps is found');
  assert.deepEqual(nothing[1], [`left to the engine in ${wrappedLines(view, 21, 708).length} lines, and the mark after “${view.slice(0, room(view, 21, 708)[0] + 1)}” has room`]);
  // The page's lines altered: [what the page is made to give, the kind of each finding].
  const ALTERED = [
    ['本机联机身份容量已满，暂不能创建新身\n份。已有身份请保留原浏览器数据后连接。\n也可返回家园进行本地练习。', ['a line that does not end after a mark: “本机联机身份容量已满，暂不能创建新身”']],
    ['服务器暂时无法创建联机身份，\n请稍后重连。不要清除原浏览器数据，\n也可。\n本地练习不会受影响。', ['drawn at 20', 'a line under four characters: “也可。”']],
    [[LINES[0] + LINES[1], LINES[2]].join('\n'), ["a line of the page's broken by the engine's filling: “本机联机身份容量已满，暂不能创建新身 ⏎ 份。已有身份请保留原浏览器数据后连接。 ⏎ 也可返回家园进行本地练习。”"]],
  ];
  assert.deepEqual(ALTERED.map(([text]) => withPage(text, third, 2)), ALTERED.map(([, found]) => found),
    "the page's lines altered: a line that ends inside a word; a fourth line of three characters, shrunk to 20; a line of thirty-seven characters, which the engine breaks at 26 — as it broke the whole sentence on the 054 build —, three lines filling the box");
  assert.deepEqual([
    byItsClauses(full, 25, 508, 3, 3), byItsClauses(full, 26, 508, 3, 3), byItsClauses(full, 25, 470, 3, 3), byItsClauses(full, 23, 470, 3, 3), byItsClauses(full, 25, 508, 2, 2),
    byItsClauses(cut, 26, 508, 3, 3),
    byItsClauses('一二三四五六，' + '一二三四五六七八九十。', 26, 200, 3, 2), byItsClauses('一二三四五六，' + '一二三四五六七八九十。', 26, 508, 2, 2),
    byItsClauses('一二三四五，六七八九十。', 26, 508, 3, 3), byItsClauses('一二，三四，五六。', 26, 508, 3, 3),
  ], [true, false, false, true, false, true, false, true, false, false],
    'the clauses read by itself: the sentence of the full library fits the band at 25 in three lines and not at 26, the panel of orders at 23 and not at 25, and no box in two; a sentence whose clauses are one to a line; a clause longer than a line fits nothing in a box of 200, and is broken in two in a box of 508; two clauses are not broken into three lines, nor three clauses of three characters into lines of four');
  assert.deepEqual([room('一二三四五，六七八九十。', 10, 100).length, room('一二三四五，六七八九十。', 10, 61).length], [1, 0], 'a mark has room while its narrower side has more than two units to spare');
  // The rule of the clauses by itself, as the rule of atMarks is read above, on characters of one em: what the page gives of [a text,
  // the size, the width, the lines, the least].
  const clauses = (text, size, width, lines = 2, least = 2) => String(page.ctx.atClauses(text, size, width, lines, least));
  const LONG = '一'.repeat(20) + '。', THIRTEEN = '一'.repeat(12) + '。', TEN = '一'.repeat(9) + '。', NINE = '一'.repeat(8) + '。';
  assert.deepEqual([
    clauses('一二三四五六，' + LONG, 10, 150), clauses('一二三四，' + TEN, 10, 100), clauses('一二，' + NINE, 10, 100),
    clauses('一二三四，' + THIRTEEN, 10, 150), clauses('一二三四五，六七八。九十十一。十二十三。', 10, 160, 3), clauses('一二三四五，六七八，九十十一。', 10, 130),
    clauses('一二三四五，六七八九。十一十。', 10, 130), clauses('一二三四，“五六七八九十”。', 10, 110), clauses('一二三四：“五六。”七八九十。', 10, 140),
    clauses('一二。三四。', 10, 150, 2, 3),
    // A text broken already is left as it came, with the breaks it came with: a text whose clauses, joined again, would be broken elsewhere
    // (the first formal run of 055 did not see the guard taken away by the reading before this one, where the join is the text itself).
    // Three lines that would leave two characters alone are not made; four characters are a line.
    clauses(TEN + '\n' + TEN, 10, 110, 2), clauses(TEN + '\n九九十。' + TEN, 10, 110, 3), clauses(TEN + '九。' + TEN, 10, 110, 3), clauses(TEN + '九九十。' + TEN, 10, 110, 3),
    // A line with one unit of room is not made either, one with three is.
    clauses('一二三四，' + TEN, 10, 101), clauses('一二三四，' + TEN, 10, 103),
  ], [
    '一二三四五六，' + LONG, '一二三四，' + TEN, '一二，' + NINE,
    '一二三四，\n' + THIRTEEN, '一二三四五，六七八。\n九十十一。十二十三。', '一二三四五，\n六七八，九十十一。',
    '一二三四五，六七八九。\n十一十。', '一二三四，\n“五六七八九十”。', '一二三四：“五六。”\n七八九十。',
    '一二。三四。',
    TEN + '\n' + TEN, TEN + '\n九九十。' + TEN, TEN + '九。' + TEN, TEN + '\n九九十。\n' + TEN,
    '一二三四，' + TEN, '一二三四，\n' + TEN,
  ], 'the clauses by themselves, from the first: a clause longer than a line is left as it came; a line that fills the box to its edge is not made — two units of room at least —; a line of three characters is not made; one of four is; of two ways with as many lines, that with the most room on its narrowest line; where one ends a sentence, that one, with less room; a clause ends at a mark though an opener follows it — the opening quote begins the next line —, and a colon before a quote stays with what is quoted where that leaves the most room; a closer stays with the mark before it; two clauses are not broken into three lines; a text broken already is left as it came, with its own breaks; three lines that would leave two characters alone are not made, and one of four characters is a line; a line with one unit of room is not made, one with three is');
  assert.equal(String(page.ctx.byClauses('一二三。' + TEN, 10, 130, 2)), '一二三。\n' + TEN, 'and where atMarks asks six characters of a line and leaves this whole, the clauses make a line of four');
  assert.equal(String(page.ctx.atMarks('一二三。' + TEN, 10, 130)), '一二三。' + TEN, 'atMarks does leave it whole');
  // The reading of the clauses by itself, on the same sentences and on the two of the line of two characters: as the page reads them.
  assert.deepEqual([byItsClauses('一二三四，“五六七八九十”。', 10, 110, 2, 2), byItsClauses('一二三四：“五六。”七八九十。', 10, 140, 2, 2),
    byItsClauses(TEN + '九。' + TEN, 10, 110, 3, 2), byItsClauses(TEN + '九九十。' + TEN, 10, 110, 3, 2),
    byItsClauses('一二三四，' + TEN, 10, 101, 2, 2), byItsClauses('一二三四，' + TEN, 10, 103, 2, 2)], [true, true, false, true, false, true], 'the clauses read by itself as the page reads them, a line as wide as its box less two units apart');
});
test('every message of the storage is broken by the page — after a mark where one has room, else by its clauses — and keeps its lines', () => {
  // Read on the 054 build: the engine's filling drew the notice “新建战役已取消，原档案与当前进度未更改：统一档案上限为24” / “份，不会自动删除。” —
  // the amount off its measure —, “…档案存在非有限数” / “字。” with one character, the mark after it in five, alone on the last line (six notices so, and two
  // messages of a failed save), and began a line with “：” in twenty-five notices and with “）” in one. From 055 the page gives the notice (23, 684) and the
  // band (22, 712) to its byClauses, in as many lines as their box holds: broken where atMarks breaks a message, else by its clauses. The rule, for
  // every message of the storage in every box that draws it at its written size: the text is what the page makes of the message; where the
  // page broke it, its lines are the engine's in every reading, at not less than the written size, every line but the last ends after a mark,
  // four characters at least, and nothing of the rule of wrapped text is found on them; and where a message is left whole though it wraps,
  // nothing of the rule of wrapped text is found on the engine's lines, and its clauses do not fit the box. The notice of an archive page,
  // which keeps two lines for every message, is not read here: a message of three lines' worth is shrunk there, as to 054.
  const { atOpening, ofASave, notice, met } = storageMessages();
  const page = screen(snapshots.firstRegion, { tab: 'home' }), MARKS = MARK;
  const editor = { tab: 'archives', archiveView: 'loadout', ...archived() };
  // [the layer, the written size, the state, the setup, the messages]: the notice on a page, which takes a third line from 59 characters;
  // the band of a failed save on a page — one line to 32 characters, two to 60, three beyond —; on an archive page, where the actions
  // begin at 1292, two at the most.
  const PLACES = [['Notice', 23, snapshots.firstRegion, { tab: 'home' }, notice], ['SaveWarning', 22, snapshots.firstRegion, { tab: 'home' }, [...atOpening, ...ofASave]], ['SaveWarning', 22, snapshots.won, editor, ofASave]];
  const named = ['the notice of a page', 'the band of a failed save on a page', 'the band of a failed save on an archive page'];
  const shown = (message, place) => {
    const [layer, , state, setup] = place;
    return screen(state, { ...setup, [layer === 'Notice' ? 'toast' : 'saveError']: message }).texts.find(box => box.layer === layer);
  };
  // The lines a box gives its text: its height in its line heights (one line is given 44 at 31).
  const linesOf = box => Math.round(box.h / box.lineHeight);
  // What the page makes of a message: by its byClauses, read of the page at the moment it is asked. A page without it — the one before
  // 055 — makes nothing of any message, and the rule then reads what the engine drew.
  const madeOf = (message, size, width, lines) => String(page.ctx.byClauses ? page.ctx.byClauses(message, size, width, lines) : message);
  // What the rule reads of the text box of a message in one of the places: what is found, and what became of the message.
  const read = (box, place, message) => {
    const [, size] = place, made = madeOf(message, size, box.w, linesOf(box)), pieces = made.split('\n'), found = [];
    const show = text => text.replaceAll('\n', '⏎');
    if (String(box.value) !== made) found.push(`drawn “${show(String(box.value))}”, where byClauses makes “${show(made)}” of it`);
    const cut = pieces.length > 1, wraps = cut || wrappedLines(made, box.size, box.w).length > 1;
    if (cut) {
      if (pieces.slice(0, -1).some(line => !MARKS.includes(line.at(-1)))) found.push(`a line that does not end after a mark: “${pieces.slice(0, -1).find(line => !MARKS.includes(line.at(-1)))}”`);
      if (pieces.some(line => [...line].length < 4)) found.push(`a line under four characters: “${pieces.find(line => [...line].length < 4)}”`);
    }
    if (wraps) for (const each of READINGS) {
      const [, widths] = each, drawn = drawnSize(made, box.w, box.h, box.size, box.lineHeight, widths), lines = wrappedLines(made, drawn, box.w, widths);
      if (cut && lines.join('\n') !== made) found.push(`a line of the page's broken by the engine's filling (in ${reading(each)}): “${lines.join(' ⏎ ')}”`);
      if (drawn < box.size) found.push(`drawn at ${drawn} (in ${reading(each)})`);
      if (faultsOf(lines, drawn, widths).length) found.push(`by the rule of wrapped text (in ${reading(each)}): ${faultsOf(lines, drawn, widths).join('; ')}`);
    }
    if (!cut && wraps && byItsClauses(message, size, box.w, linesOf(box), 2)) found.push('left to the engine, and its clauses fit the box');
    return { found, cut, wraps, made, size: drawnSize(made, box.w, box.h, box.size, box.lineHeight, FONTS[0][1]) };
  };
  // For each place: broken by the page, whole on one line, left to the engine's filling.
  const tally = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], left = [[], [], []], broken = [[], [], []], sizes = [[], [], []];
  for (const [at, place] of PLACES.entries()) for (const message of place[4]) {
    const what = read(shown(message, place), place, message);
    assert.deepEqual(what.found, [], `“${message}” in ${named[at]}: as the page breaks it`);
    tally[at][what.cut ? 0 : what.wraps ? 2 : 1]++;
    if (what.cut) broken[at].push(what.made), sizes[at].push(what.size);
    else if (what.wraps) left[at].push(message);
  }
  assert.deepEqual([notice.length, atOpening.length, ofASave.length, new Set(ofASave).size], [121, 5, 119, 119], '121 notices, five messages of a load and 119 of a save');
  assert.deepEqual(tally, [[61, 59, 1], [24, 98, 2], [20, 97, 2]],
    'what becomes of the messages in each box: of the notices sixty-one broken by the page, fifty-nine whole, one left to the engine; of the messages of a failed save twenty-four, ninety-eight and two on a page, and twenty, ninety-seven and two on an archive page');
  // The engine draws every text the page makes at the written size of its box — none above it, none below: no message takes fewer lines
  // than its box holds, and none is shrunk.
  assert.deepEqual(sizes.map((list, at) => [named[at], list.length, list.every(size => size === PLACES[at][1])]), named.map((name, at) => [name, tally[at][0], true]),
    'every text the page makes is drawn at the written size of its box');
  // The ones left are one sentence — the longest reason of Archives, of a character a player never meets —: by its clauses it wants three
  // lines and its box has two. The engine breaks it where a Latin word begins, at its written size, and nothing is found on its lines.
  const REASON = '战役标识须为1至64位ASCII字母、数字、下划线或连字符，且以字母或数字开头';
  assert.equal([...met.notice, ...met.atOpening, ...met.ofASave].some(message => message.endsWith(REASON)), false, 'a reason no player meets');
  assert.deepEqual(left, [[`出征草案未保存：本地档案或编队无效：${REASON}`], [`战役与统一档案未写入：本地档案或编队无效：${REASON}`, `档案编码失败，未写入：本地档案或编队无效：${REASON}`], [`战役与统一档案未写入：本地档案或编队无效：${REASON}`, `档案编码失败，未写入：本地档案或编队无效：${REASON}`]],
    'the messages left to the engine');
  assert.deepEqual([wrappedLines(left[0][0], 23, 684), wrappedLines(left[1][0], 22, 712)], [[`出征草案未保存：本地档案或编队无效：战役标识须为1至64位`, `ASCII字母、数字、下划线或连字符，且以字母或数字开头`], [`战役与统一档案未写入：本地档案或编队无效：战役标识须为1至64位`, `ASCII字母、数字、下划线或连字符，且以字母或数字开头`]],
    'as the engine fills it');
  assert.deepEqual([byItsClauses(left[0][0], 23, 684, 2, 2), byItsClauses(left[0][0], 23, 684, 3, 2)], [false, true], 'its clauses fit three lines, and not the two its box has');
  // Why by hand, as the engine filled five messages on the 054 build — the estimate of the tests draws the same lines —; and what the page
  // makes of them: the prefix the storage sets before a reason on a line of its own, the reason on the next.
  const PREFIX = '新建战役已取消，原档案与当前进度未更改：';
  const off = notice.find(message => message.includes('上限为24份')), alone = notice.find(message => message.includes('档案存在非有限数字'));
  const plain = notice.find(message => message === `${PREFIX}本地档案或编队无效：必须为普通对象`), bracket = notice.find(message => message.includes('统一档案已满（24份）'));
  const tight = ofASave.find(message => message === '战役与统一档案未写入：本地档案或编队无效：摘要与最终战役状态不一致');
  const FIVE = [off, alone, plain, bracket, tight], placeOf = message => message === tight ? 1 : 0, sizeOf = message => message === tight ? [22, 712, 2] : [23, 684, bracket === message ? 3 : 2];
  assert.ok(FIVE.every(Boolean) && new Set(FIVE).size === 5, 'the five messages are among those of the storage');
  assert.deepEqual(FIVE.map(message => wrappedLines(message, sizeOf(message)[0], sizeOf(message)[1])), [
    [`${PREFIX}统一档案上限为24`, '份，不会自动删除。'], [`${PREFIX}档案存在非有限数`, '字。'], [`${PREFIX}本地档案或编队无效`, '：必须为普通对象'],
    [`${PREFIX}统一档案已满（24份`, '）；本次最终状态与档案均未保存，旧档案未删除。请勿关闭页', '面。'], ['战役与统一档案未写入：本地档案或编队无效：摘要与最终战役状态不一', '致'],
  ], 'as the engine filled them: the amount off its measure; one character and its mark alone; a line begun with a colon; a line begun with a bracket and one character and its mark alone; one character alone');
  assert.deepEqual(FIVE.map(message => String(page.ctx.byClauses(message, ...sizeOf(message)))), [
    `${PREFIX}\n统一档案上限为24份，不会自动删除。`, `${PREFIX}\n档案存在非有限数字。`, `${PREFIX}\n本地档案或编队无效：必须为普通对象`,
    `${PREFIX}\n统一档案已满（24份）；本次最终状态与档案均未保存，\n旧档案未删除。请勿关闭页面。`, '战役与统一档案未写入：本地档案或编队无效：\n摘要与最终战役状态不一致',
  ], 'and what the page makes of them');
  // Of the sixty-one the page breaks, forty-eight are a campaign given up: the prefix on a line of its own and the reason on the next. Three
  // notices take three lines — the imported campaign with the sentence of a legacy save behind it, the library too full for a final state, and
  // that longest reason after the prefix —.
  const threes = broken[0].filter(text => text.split('\n').length === 3);
  assert.deepEqual([broken[0].length, broken[0].filter(text => text.startsWith(PREFIX + '\n')).length, broken[0].filter(text => text.startsWith(PREFIX)).length], [61, 48, 48], 'forty-eight of the sixty-one notices the page breaks begin with the prefix on a line of its own');
  assert.deepEqual(threes, [
    '已读取有限资源v2战役副本；原v2存档不变。\n档案与战役尚未写入新存储，须保存成功后才算封存。\n检测到旧版v1单机存档，已原样保留，不导入、不兑换档案。',
    `${PREFIX}\n统一档案已满（24份）；本次最终状态与档案均未保存，\n旧档案未删除。请勿关闭页面。`,
    '新建战役已取消，原档案与当前进度未更改：\n本地档案或编队无效：战役标识须为1至64位ASCII字母、\n数字、下划线或连字符，且以字母或数字开头',
  ], 'and three take three lines');
  // Why a line is made to end where a sentence ends, where the lines are as few: three messages carry the sentence of a legacy save behind
  // two sentences of their own, and each line is one of them. By the room of the narrowest line alone the page gave “…已保留原文；” /
  // “当前仅临时游玩。明确新建须先安全备份，不能自动覆盖。” and “…当前仅临时游玩；” / “请重试读取，未保存任何数据。检测到旧版v1单机存档，” /
  // “已原样保留，不导入、不兑换档案。” — a sentence in two lines, and two in one.
  const LEGACY = '检测到旧版v1单机存档，已原样保留，不导入、不兑换档案。', withLegacy = [...notice, ...atOpening, ...ofASave].filter(message => message.endsWith(LEGACY) && message !== LEGACY);
  assert.equal(withLegacy.length, 3, 'three messages carry the sentence of a legacy save');
  const inBand = message => [...atOpening, ...ofASave].includes(message);
  assert.deepEqual(withLegacy.map(message => [inBand(message), String(page.ctx.byClauses(message, inBand(message) ? 22 : 23, inBand(message) ? 712 : 684, 3)).split('\n')]), [
    [false, ['已读取有限资源v2战役副本；原v2存档不变。', '档案与战役尚未写入新存储，须保存成功后才算封存。', LEGACY]],
    [true, ['档案无法读取或版本不受支持，已保留原文；当前仅临时游玩。', '明确新建须先安全备份，不能自动覆盖。', LEGACY]],
    [true, ['无法取得不重复的战役标识，', '当前仅临时游玩；请重试读取，未保存任何数据。', LEGACY]],
  ], 'and in each of them a line ends where a sentence ends — in the last, the first sentence begins apart');
  // The rule of itself: with the page making nothing of any text, the five are found — by the clauses that fit the box, and on the engine's
  // lines by the rule of wrapped text where it has something; the page's lines altered, each is found by what is wrong with it; and the
  // reading of the clauses by itself, on known messages.
  // What kind each finding is: its first words, without what it reads or the reading it was read in.
  const kinds = found => found.map(finding => finding.split(/[“:\d]/)[0].replace(/ \(in .*$/, ''));
  const LEFT = 'left to the engine, and its clauses fit the box', FAULT = 'by the rule of wrapped text';
  // The page made to give a text: what the rule reads of the text box the page then draws for the message in its place.
  const withPage = (give, message, at) => {
    const kept = page.ctx.byClauses, value = give(message);
    page.ctx.byClauses = give;
    try { return read({ ...shown(message, PLACES[at]), value }, PLACES[at], message).found; } finally { page.ctx.byClauses = kept; }
  };
  const whole = text => text;
  assert.deepEqual(FIVE.map(message => withPage(whole, message, placeOf(message))).map(found => [found.length, kinds(found).filter(kind => kind === LEFT).length, kinds(found).filter(kind => kind !== LEFT).every(kind => kind === FAULT)]),
    FIVE.map(() => [1 + READINGS.length, 1, true]),
    'with the page making nothing of any text, each of the five is found by its clauses that fit the box, and on the engine\'s lines by the rule of wrapped text in every reading');
  const each = [...Array(READINGS.length).fill('drawn at ')], ALTERED = [
    [off.slice(0, 18) + '\n' + off.slice(18), ['a line that does not end after a mark']],
    [`${PREFIX}\n统一档案上限为24份，不会自动删除。\n请。`, ['a line under four characters', ...each.flatMap(() => ['drawn at ', FAULT])]],
    // Thirty-six characters and an amount on a line: drawn at 18, where they fit — at 19 they do not, and three lines do not fill the band.
    [`${off}\n请勿关闭本页面。`, each],
  ];
  assert.deepEqual(ALTERED.map(([value]) => withPage(() => value, off, 0)).map(found => [kinds(found), found[0]]),
    [[ALTERED[0][1], `a line that does not end after a mark: “${off.slice(0, 18)}”`], [ALTERED[1][1], `a line under four characters: “请。”`], [ALTERED[2][1], `drawn at 18 (in ${reading(READINGS[0])})`]],
    "the page's lines altered: found by a line that ends inside a word; by a line under four characters, drawn small for its fourth line and one left alone by the rule of wrapped text; by a line too long for the box, which the engine draws small");
  // A line of the page's too long for its box, in a box of three lines: the engine fills it there — into three lines, which the box holds —,
  // and the page's line is not the engine's: found first of all, in every reading.
  const FILLING = "a line of the page's broken by the engine's filling", ofWhat = finding => finding.split(' (in ')[0];
  const tooLong = withPage(() => `${PREFIX}统一档案已满（24份）；本次最终状态与档案均未保存，\n旧档案未删除。请勿关闭页面。`, bracket, 0);
  assert.deepEqual([ofWhat(tooLong[0]), tooLong.filter(finding => ofWhat(finding) === FILLING).length, new Set(kinds(tooLong))], [FILLING, READINGS.length, new Set([FILLING, FAULT])],
    "a line of the page's too long for the box of three lines: found by the engine's filling in every reading, and by the rule of wrapped text on the engine's lines");
  // What is drawn and what byClauses makes of the message read apart: the text as the page draws it, and byClauses then made to give the
  // message whole — each is found first by what is drawn not being what byClauses makes, then as left to the engine.
  const drawnApart = (message, at) => {
    const view = shown(message, PLACES[at]), kept = page.ctx.byClauses;
    page.ctx.byClauses = whole;
    try { return read(view, PLACES[at], message).found; } finally { page.ctx.byClauses = kept; }
  };
  assert.deepEqual(FIVE.map(message => drawnApart(message, placeOf(message))).map(found => [found[0].startsWith('drawn “'), kinds(found).filter(kind => kind.startsWith('drawn ')).length, kinds(found).at(-1) === LEFT, found.length]),
    FIVE.map(() => [true, 1, true, 2 + READINGS.length]), 'what is drawn read apart from what byClauses makes: each of the five is found by it, and by it alone of its kind, first; and as left to the engine, last');
  assert.deepEqual([lineWidth(off, 18, FONTS[0][1]) <= 684, lineWidth(off, 19, FONTS[0][1]) <= 684, off.length], [true, false, 38], 'the amount of the library in a line at 18 and not at 19');
  assert.deepEqual([
    byItsClauses(off, 23, 684, 2, 2), byItsClauses(off, 23, 684, 1, 1), byItsClauses(left[0][0], 23, 684, 2, 2), byItsClauses(left[0][0], 23, 684, 3, 2),
    byItsClauses('一二三四五六，' + '一'.repeat(40) + '。', 23, 684, 2, 2),
  ], [true, false, false, true, false], 'the clauses read by itself: two clauses that fit two lines and not one; a sentence whose clauses want three lines, and do not fit two; a clause longer than a line');
});

test('the reason under the button of the server campaign is broken by the page, in two or three lines at 25, and keeps its lines', () => {
  // Until 055 the sentence under the button of the server campaign — why the client could not connect, or the page's own where nothing was tried — was
  // given to the engine whole, in a box of 684 by 110 at 24, drawn at 25: the engine filled it, and on the 055 build the sentence of the full library
  // stood “本机联机身份容量已满，暂不能创建新身份。已有身份请保留” / “原浏览器数据后连接。也可返回家园进行本地练习。” (the picture of the trial 438).
  // From 056 the page gives it to connectNote(): where atMarks breaks it, so; else by its clauses in two or three lines at 25 — the size the engine
  // draws a text at in this box where its lines fit at 25 —; where nothing has room at 25, in three lines at 24. Two lines are not made at 24: drawn
  // at 25, a line of them that does not fit there is broken by the engine's filling, and as three lines they still fill the box. The rule, on every
  // screen that stands before the connection: the text is what the page makes of its sentence; where the page broke it, its lines are the engine's in
  // every reading, at 24 or 25, every line but the last ends after a mark, four characters at least, and nothing of the rule of wrapped text is found
  // on them; where it is left whole, it is one line at the size it is drawn at; and its box keeps its place, under the button and above the band of a notice.
  const source = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  assert.deepEqual([...source.matchAll(/this\.text\(this\.connectNote\((.*?)\), (\d+), (\d+), (\d+), C\.muted, (\d+), 'left', (\d+)\);/g)].map(([, what, x, y, size, width, height]) =>
    [what, Number(x), Number(y), Number(size), Number(width), Number(height)]),
  [["this.netError || '需要从同源联机预览地址打开，普通静态预览没有服务器。'", 48, 1200, 24, 684, 110]], 'the page asks connectNote of the sentence under the button of the server campaign, alone, in its box');
  const page = screen(snapshots.firstRegion), MARKS = MARK;
  const boxOf = view => view.texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 1200);
  // What the rule reads of the text box under the button: what is found, and what became of the sentence. What the page makes is read of the page
  // at the moment it is asked; a page without connectNote — the one before 056 — makes nothing of any sentence, and the rule then reads what the engine drew.
  const read = box => {
    assert.deepEqual([box.w, box.h, box.size, box.lineHeight], [684, 110, 24, 34], 'the box: 684 wide, 110 high, three lines of 34 at 24');
    assert.ok(box.y >= 1060 + 120 && box.y + box.h <= 1320, `the box stands from ${box.y} to ${box.y + box.h}: under the button, above the band of a notice`);
    const sentence = unbroken(box.value), made = String(page.ctx.connectNote ? page.ctx.connectNote(sentence) : sentence), own = made.split('\n'), found = [];
    const show = text => text.replaceAll('\n', '⏎');
    if (String(box.value) !== made) found.push(`drawn “${show(String(box.value))}”, where connectNote makes “${show(made)}” of it`);
    const cut = own.length > 1;
    if (cut) {
      if (own.slice(0, -1).some(line => !MARKS.includes(line.at(-1)))) found.push(`a line that does not end after a mark: “${own.slice(0, -1).find(line => !MARKS.includes(line.at(-1)))}”`);
      if (own.some(line => [...line].length < 4)) found.push(`a line under four characters: “${own.find(line => [...line].length < 4)}”`);
      if (own.length > 3) found.push(`${own.length} lines, and the box holds three`);
    }
    for (const each of READINGS) {
      const [, widths] = each, drawn = drawnSize(made, box.w, box.h, box.size, box.lineHeight, widths), lines = wrappedLines(made, drawn, box.w, widths);
      if (cut && lines.join('\n') !== made) found.push(`a line of the page's broken by the engine's filling (in ${reading(each)}): “${lines.join(' ⏎ ')}”`);
      if (drawn < 24) found.push(`drawn at ${drawn} (in ${reading(each)})`);
      if (cut && faultsOf(lines, drawn, widths).length) found.push(`by the rule of wrapped text (in ${reading(each)}): ${faultsOf(lines, drawn, widths).join('; ')}`);
      if (!cut && lines.length > 1) found.push(`left to the engine in ${lines.length} lines (in ${reading(each)})`);
    }
    return { found, cut, lines: own.length, made, sentence, size: drawnSize(made, box.w, box.h, box.size, box.lineHeight, FONTS[0][1]) };
  };
  const screens = [...textScreens()].filter(([name]) => /^network (?:before connecting|connect reason \d+)$/.test(name));
  assert.equal(screens.length, 31, 'the page’s own sentence, and the thirty sentences the reminder can show');
  const reads = [];
  for (const [name, view] of screens) {
    assert.deepEqual([view.ctx.tab, view.ctx.online, view.ctx.netBusy, view.ctx.modal], ['network', false, false, ''], `${name}: the page stands before the connection`);
    assert.ok(view.controls.has('connect-online') && !view.texts.some(box => box.layer === 'NetworkError'), `${name}: the button of the server campaign is drawn, and no band of the reminder`);
    const what = read(boxOf(view));
    assert.deepEqual(what.found, [], `${name}: the reason under the button as the page breaks it`);
    reads.push({ name, ...what });
  }
  // What becomes of the sentences, read and pinned: nine broken by the page — one in three lines, eight in two —, twenty-two whole on one line, none
  // left to the engine; every text the page makes is drawn at 25, the size it was made at.
  const tally = [0, 0], broken = reads.filter(what => what.cut);
  for (const what of reads) tally[what.cut ? 0 : 1]++;
  assert.deepEqual([...tally, broken.filter(what => what.lines === 3).length, broken.filter(what => what.lines === 2).length, new Set(broken.map(what => what.size))],
    [9, 22, 1, 8, new Set([25])], 'nine sentences broken by the page — one in three lines, eight in two —, twenty-two whole on one line, none left to the engine; all drawn at 25');
  const madeOf = sentence => { const what = reads.find(what => what.sentence === sentence); assert.ok(what, `the sentence is drawn: ${sentence}`); return what.made; };
  const full = '本机联机身份容量已满，暂不能创建新身份。已有身份请保留原浏览器数据后连接。也可返回家园进行本地练习。';
  const LINES = ['本机联机身份容量已满，暂不能创建新身份。', '已有身份请保留原浏览器数据后连接。', '也可返回家园进行本地练习。'];
  assert.deepEqual([madeOf(full), madeOf('需要从同源联机预览地址打开，普通静态预览没有服务器。')], [LINES.join('\n'), '需要从同源联机预览地址打开，普通静态预览没有服务器。'],
    'the sentence of the full library in three lines, as the page gives it in the band of the reminder; the page’s own sentence whole');
  assert.deepEqual(wrappedLines(full, 25, 684), ['本机联机身份容量已满，暂不能创建新身份。已有身份请保留', '原浏览器数据后连接。也可返回家园进行本地练习。'],
    'as the engine filled it at 25, as the 055 build drew it under the button');
  const TWO = [
    ['无法安全恢复待确认指令；原记录未覆盖，请保留本标签并检查浏览器存储。', '无法安全恢复待确认指令；原记录未覆盖，\n请保留本标签并检查浏览器存储。'],
    ['连接中断或服务器不可用；不确定的指令已保留，请重试，勿重复开新局。', '连接中断或服务器不可用；\n不确定的指令已保留，请重试，勿重复开新局。'],
    ['无法安全创建联机身份：请使用支持 Web Locks 的现代浏览器；本地练习不受影响。', '无法安全创建联机身份：\n请使用支持 Web Locks 的现代浏览器；本地练习不受影响。'],
    ['服务器暂时无法创建联机身份，请稍后重连。不要清除原浏览器数据，本地练习不会受影响。', '服务器暂时无法创建联机身份，请稍后重连。\n不要清除原浏览器数据，本地练习不会受影响。'],
    ['服务器身份已失效；原凭据未删除，请检查服务器数据是否恢复。', '服务器身份已失效；原凭据未删除，\n请检查服务器数据是否恢复。'],
    ['服务器暂不可用，指令结果未知；已保留原指令，请稍后重试。', '服务器暂不可用，指令结果未知；\n已保留原指令，请稍后重试。'],
  ];
  assert.deepEqual(TWO.map(([sentence]) => [madeOf(sentence), madeOf(sentence).split('\n').length]), TWO.map(([, made]) => [made, 2]),
    'six of the eight in two lines at 25: broken by atMarks, each where a line has the most room on its narrower side; the first after its mark though a later one has as much');
  assert.deepEqual([byItsClauses(TWO[0][0], 25, 684, 2, 2), byItsClauses(full, 25, 684, 2, 2), byItsClauses(full, 25, 684, 3, 3)],
    [true, false, true], 'the clauses read by itself: the first of them fits two lines at 25, and the sentence of the full library fits three and no two');
  // Why the lines are made at 25, and why two are never made at 24: the engine's search for the size, as its source reads it (text-processing.ts,
  // _calculateShrinkFont) — the largest size, one above the written at most, at which the lines fit the box with its line height. Asked of the page
  // directly, on characters of one em: a clause of twenty-eight and two of five — twenty-seven characters and their marks.
  const ONE = '一', LONG = ONE.repeat(27) + '，', FIVE = ONE.repeat(4) + '。', at24 = [LONG, FIVE, FIVE].join('\n'), two24 = [LONG, FIVE + FIVE].join('\n');
  assert.deepEqual([byItsClauses(LONG + FIVE + FIVE, 25, 684, 2, 2), byItsClauses(LONG + FIVE + FIVE, 25, 684, 3, 3), byItsClauses(LONG + FIVE + FIVE, 24, 684, 2, 2), byItsClauses(LONG + FIVE + FIVE, 24, 684, 3, 3)],
    [false, false, true, true], 'nothing has room at 25; at 24 two lines fit, and three');
  assert.deepEqual([String(page.ctx.connectNote(LONG + FIVE + FIVE)), drawnSize(at24, 684, 110, 24, 34), wrappedLines(at24, 25, 684)],
    [at24, 24, [ONE.repeat(26), ONE + '，', FIVE, FIVE]], 'so three lines are made at 24, and drawn at 24, as they were made: at 25 the engine would break the first and make four, and four do not fill the box');
  assert.deepEqual([drawnSize(two24, 684, 110, 24, 34), wrappedLines(two24, 25, 684)], [25, [ONE.repeat(26), ONE + '，', FIVE + FIVE]],
    'why two are not made at 24: they would be drawn at 25, where the first does not fit and is broken by the engine’s filling, and three lines fill the box');
  assert.deepEqual(wrappedLines(LONG + FIVE + FIVE, 25, 684), [ONE.repeat(26), ONE + '，' + FIVE + FIVE], 'and left to the engine at 25, the whole sentence is so filled: one character and its mark carried to the next line');
  assert.deepEqual([drawnSize(LINES.join('\n'), 684, 110, 24, 34), drawnSize(TWO[0][1], 684, 110, 24, 34), drawnSize(ONE.repeat(27), 684, 110, 24, 34)],
    [25, 25, 25], 'lines made at 25 — three, two, one — are drawn at 25');
  assert.equal(String(page.ctx.connectNote(ONE.repeat(28) + '，' + FIVE)), ONE.repeat(28) + '，' + FIVE, 'a clause longer than a line at 24 is left to the engine, as it came');
  // Why three are asked at 25 before anything at 24, why 24 is the least size asked, and why never four lines: sentences no client and no page
  // writes today, asked of the page directly, on characters of one em. Three lines that have room at 25 are made there — the way that ends the
  // most lines at the end of a sentence among those —; at 24 one way more has room, and it ends one line more at a sentence. Clauses that have
  // room at 23 and none at 24 are left to the engine whole, and four clauses that want four lines are left to the engine whole (made, they
  // would be drawn at 19 to fit the box).
  const C1 = ONE.repeat(9) + '。', C2 = '二'.repeat(9) + '。', C3 = '三'.repeat(16) + '，', C4 = '四'.repeat(10) + '。', WIDE = ONE.repeat(28) + '，', WIDE2 = '二'.repeat(28) + '。';
  const LINES_OF_FOUR = [ONE.repeat(9) + '，', '二'.repeat(24) + '，', '三'.repeat(24) + '，', '四'.repeat(24) + '。'], WANTS_FOUR = LINES_OF_FOUR.join('');
  assert.deepEqual([byItsClauses(C1 + C2 + C3 + C4, 25, 684, 2, 2), byItsClauses(C1 + C2 + C3 + C4, 25, 684, 3, 3), String(page.ctx.connectNote(C1 + C2 + C3 + C4))],
    [false, true, [C1 + C2, C3, C4].join('\n')], 'a sentence that fits three lines at 25 and no two: made there, in the way that ends the most lines at the end of a sentence among those with room at 25');
  assert.deepEqual([byItsClauses(C1 + C2 + C3 + C4, 24, 684, 3, 3), String(page.ctx.atClauses(C1 + C2 + C3 + C4, 24, 684, 3, 3)), drawnSize([C1, C2, C3 + C4].join('\n'), 684, 110, 24, 34)],
    [true, [C1, C2, C3 + C4].join('\n'), 24], 'made at 24 it would be another text — a way that ends one line more at a sentence has room there —, drawn at 24: so three are asked at 25 first');
  assert.deepEqual([byItsClauses(WIDE + WIDE2 + FIVE, 24, 684, 3, 3), byItsClauses(WIDE + WIDE2 + FIVE, 23, 684, 3, 3), String(page.ctx.atClauses(WIDE + WIDE2 + FIVE, 23, 684, 3, 3)), String(page.ctx.connectNote(WIDE + WIDE2 + FIVE))],
    [false, true, [WIDE, WIDE2, FIVE].join('\n'), WIDE + WIDE2 + FIVE], 'three clauses of twenty-nine characters: room at 23 and none at 24, and left to the engine whole — 24 is the least size the page asks');
  assert.deepEqual([byItsClauses(WANTS_FOUR, 24, 684, 3, 3), byItsClauses(WANTS_FOUR, 24, 684, 4, 4), String(page.ctx.atClauses(WANTS_FOUR, 24, 684, 4, 3)), drawnSize(LINES_OF_FOUR.join('\n'), 684, 110, 24, 34), String(page.ctx.connectNote(WANTS_FOUR))],
    [false, true, LINES_OF_FOUR.join('\n'), 19, WANTS_FOUR], 'four clauses that want four lines: left to the engine whole — the page never makes four, which would be drawn at 19 to fit the box');
  // The rule of itself: with the page making nothing of any sentence — as the page before 056 —, each sentence that wraps is found, left to the engine
  // in every reading; what is drawn read apart from what connectNote makes is found first by it; and the page's lines altered, each is found by what is wrong with it.
  const whole = text => text;
  // What kind each finding is: without what it reads and the reading it was read in.
  const kinds = found => found.map(finding => finding.split(' (in ')[0].split(' “')[0].replace(/:$/, '').replace(/^drawn at \d+/, 'drawn at'));
  const NOTHING = `left to the engine in 2 lines`;
  const withPage = (give, sentence) => {
    const view = screens.find(([, view]) => unbroken(boxOf(view).value) === sentence)[1], kept = page.ctx.connectNote;
    page.ctx.connectNote = give;
    try { return read({ ...boxOf(view), value: give(sentence) }).found; } finally { page.ctx.connectNote = kept; }
  };
  assert.deepEqual([full, TWO[0][0]].map(sentence => withPage(whole, sentence)).map(found => [found.length, new Set(kinds(found))]),
    [[READINGS.length, new Set([NOTHING])], [READINGS.length, new Set([NOTHING])]], 'with the page making nothing of any sentence, a sentence that wraps is found — left to the engine in two lines —, in every reading, and by nothing else');
  assert.deepEqual([full, TWO[0][0], '需要从同源联机预览地址打开，普通静态预览没有服务器。'].map(sentence => withPage(whole, sentence).length > 0),
    [true, true, false], 'and one that fits a line is not found');
  const drawnApart = sentence => {
    const view = screens.find(([, view]) => unbroken(boxOf(view).value) === sentence)[1], kept = page.ctx.connectNote;
    page.ctx.connectNote = whole;
    try { return read(boxOf(view)).found; } finally { page.ctx.connectNote = kept; }
  };
  assert.deepEqual([full, TWO[0][0]].map(sentence => { const found = drawnApart(sentence); return [found.length, kinds(found)[0], new Set(kinds(found).slice(1))]; }),
    [[1 + READINGS.length, 'drawn', new Set([NOTHING])], [1 + READINGS.length, 'drawn', new Set([NOTHING])]],
    'what is drawn read apart from what connectNote makes: found first by it alone, then as left to the engine in every reading');
  const FILLING = "a line of the page's broken by the engine's filling", MARKLESS = 'a line that does not end after a mark', FOUR = '4 lines, and the box holds three', SMALL = 'drawn at', SHORT = 'a line under four characters', WRAPPED = 'by the rule of wrapped text';
  // [what the page is made to give, the kinds of its findings, how many].
  const ALTERED = [
    [[LINES[0] + LINES[1], LINES[2]].join('\n'), [FILLING], READINGS.length],
    [['本机联机身份容量已满，暂不能创建新身', '份。已有身份请保留原浏览器数据后连接。', LINES[2]].join('\n'), [MARKLESS], 1],
    [[LINES[0], LINES[1], LINES[2].slice(0, 2), LINES[2].slice(2)].join('\n'), [FOUR, MARKLESS, SHORT, SMALL], 3 + READINGS.length],
    // A last line of one word, of four characters and two em: by the rule of wrapped text alone, in every reading.
    [[LINES[0], LINES[1], '1234'].join('\n'), [WRAPPED], READINGS.length],
  ];
  assert.deepEqual(ALTERED.map(([text]) => { const found = withPage(() => text, full); return [new Set(kinds(found)), found.length]; }),
    ALTERED.map(([, kindsOf, many]) => [new Set(kindsOf), many]),
    'the page’s lines altered: a line of thirty-seven characters, which the engine breaks at 25; one that ends inside a word, as the 054 build drew the reminder in the band; four lines, more than the box holds — two of them out of its last, one of two characters —, drawn at 19 to fit it; a last line of one word, by the rule of wrapped text in every reading');
});

test('the tips of the battle help and the second paragraph of the identity card are broken by the page, each line but the last ending at a mark, and keep their lines', () => {
  // From 063. The engine fills a line to the edge of its box and breaks a Chinese sentence between any two characters. Left to it, on
  // the 057 build's pictures (360×640), every tip of the battle help cut a word: “服务器成长完成42点后，到档案选” / “择兵员和补给并保存。创建或
  // 加入”, “先点己方部队，再点相邻地点并行” / “军。途中…”, “点「编队 / 补兵」：每方最多3队。可” / “分兵5名、…” and “…停驻队。补兵数” / “量可切换…”,
  // “据点连到本营，并留有粮食。断供” / “降低战力…” and “…开始损耗；粮” / “铁储量有限。…”, “攻破敌本营或让敌无法续战即获” / “胜。最长30分钟…” with
  // “平局。” alone on the last line, “断线宽限累计，重连不清零。未知” / “指令请保留页面重试；…”; and the second paragraph of the identity card cut
  // “身份” (“……当前为本机演示身” / “份，…”). From 063 the page breaks them — after a mark where one has room, else by their clauses —, at the
  // size the engine draws them at; every line but the last ends at a mark, and the engine keeps the page's lines in every reading. The
  // first paragraph of the card is left to the engine: its break leaves the amount at the head of the second line with its word (054).
  // The fifth tip has a comma more (“……或让敌无法续战，即获胜。”): without it one clause is seventeen characters, longer than a line at 39.
  const MARK = '。，；：、！？', whole = lines => lines.join('');
  const TIPS = [
    '服务器成长完成42点后，到档案选择兵员和补给并保存。创建或加入六位码房间，双方准备开战。',
    '先点己方部队，再点相邻地点并行军。途中选择出发点可撤回；部队交会时会自动交战。',
    `点「编队 / 补兵」：每方最多${BATTLE_RULES.squadSlots}队。可分兵5名、合并同地停驻队。补兵数量可切换1/5名；需己方连通营地、已解锁兵种和足额物资。`,
    '据点连到本营，并留有粮食。断供降低战力，持续30秒开始损耗；粮铁储量有限。灰色地点未侦察。',
    `持续控制中城可得分，达到${BATTLE_RULES.scoreTarget}分、攻破敌本营或让敌无法续战，即获胜。最长${BATTLE_RULES.timeLimit / 60}分钟，比积分，相同则平局。`,
    '断线宽限累计，重连不清零。未知指令请保留页面重试；撤军判负。战损只影响远征副本，不扣原档。',
  ];
  const AS_THE_ENGINE_FILLED = [
    ['服务器成长完成42点后，到档案选', '择兵员和补给并保存。创建或加入', '六位码房间，双方准备开战。'],
    ['先点己方部队，再点相邻地点并行', '军。途中选择出发点可撤回；部队', '交会时会自动交战。'],
    ['点「编队 / 补兵」：每方最多3队。可', '分兵5名、合并同地停驻队。补兵数', '量可切换1/5名；需己方连通营地、', '已解锁兵种和足额物资。'],
    ['据点连到本营，并留有粮食。断供', '降低战力，持续30秒开始损耗；粮', '铁储量有限。灰色地点未侦察。'],
    ['持续控制中城可得分，达到100分、', '攻破敌本营或让敌无法续战即获', '胜。最长30分钟，比积分，相同则', '平局。'],
    ['断线宽限累计，重连不清零。未知', '指令请保留页面重试；撤军判负。', '战损只影响远征副本，不扣原档。'],
  ];
  // How the engine filled the fifth tip as it was worded to 062.
  const asItWas = TIPS[4].replace('无法续战，即获胜', '无法续战即获胜');
  assert.deepEqual([...TIPS.slice(0, 4), asItWas, ...TIPS.slice(5)].map(tip => wrappedLines(tip, 39, 620)), AS_THE_ENGINE_FILLED, 'left to the engine, as the 057 build drew them');
  const keeps = (name, box) => {
    const made = String(box.value), lines = made.split('\n');
    assert.ok(lines.slice(0, -1).every(line => MARK.includes(line.slice(-1))), `${name}: every line but the last ends at a mark: ${JSON.stringify(lines)}`);
    for (const read of READINGS) {
      const size = drawnSize(made, box.w, box.h, box.size, box.lineHeight, read[1]);
      assert.ok(size >= box.size && lines.every(line => lineWidth(line, size, read[1]) <= box.w), `${name}: drawn at ${box.size}→${size}, each line in its box (in ${reading(read)})`);
      assert.deepEqual(wrappedLines(made, size, box.w, read[1]), lines, `${name}: the engine keeps the page's lines at ${size} (in ${reading(read)})`);
    }
    return lines;
  };
  const tips = [0, 1, 2].map(at => screen(snapshots.won, { tab: 'network', modal: 'battle-help', battleHelpPage: at }).texts.filter(box => box.w === 620 && box.size === 38));
  assert.deepEqual(tips.map(boxes => boxes.length), [2, 2, 2], 'two tips on each of the three pages');
  const lines = tips.map((boxes, page) => boxes.map((box, i) => keeps(`tip ${page * 2 + i + 1}`, box)));
  assert.deepEqual(lines.map(boxes => boxes.map(whole)), [[TIPS[0], TIPS[1]], [TIPS[2], TIPS[3]], [TIPS[4], TIPS[5]]], 'the lines make each sentence, character for character');
  assert.deepEqual(lines.map(boxes => boxes.map(made => made.length)), [[4, 4], [5, 4], [4, 4]], 'four lines each, five for the third');
  assert.equal(lines[2][0].at(-1), '比积分，相同则平局。', 'the last line of the fifth tip is a clause, not “平局。” alone');
  // The identity card: the second paragraph written in two lines, where the page would break it after its first sentence; the first
  // left to the engine; drawn at 27 as before.
  const identity = screen(snapshots.won, { tab: 'network' }), card = identity.texts.find(box => box.x === 58 && box.w === 664 && box.size === 26);
  const FIRST = '联机成长与本地练习分开：必须先在服务器记录下完成42点，再用自己的远征档案参战。', SECOND = '已有本地档不会上传、扣除或覆盖。当前为本机演示身份，不是公开账号服务。';
  const MADE = FIRST + '\n\n' + SECOND.replace('覆盖。', '覆盖。\n');
  assert.equal(String(card.value), MADE, 'the card: its first paragraph left to the engine, its second written in two lines');
  assert.equal(String(identity.ctx.atMarks(SECOND, 27, 664)), MADE.split('\n\n')[1], 'the two lines are the ones the page breaks a sentence into after a mark: at 27 both fit');
  assert.deepEqual(wrappedLines(SECOND, 27, 664), ['已有本地档不会上传、扣除或覆盖。当前为本机演示身', '份，不是公开账号服务。'], 'left to the engine, as the 057 build drew it');
  for (const read of READINGS) {
    const size = drawnSize(MADE, card.w, card.h, card.size, card.lineHeight, read[1]);
    assert.equal(size, 27, `the card is drawn at 27 as before (in ${reading(read)})`);
    assert.deepEqual(wrappedLines(MADE, size, card.w, read[1]).slice(-2), MADE.split('\n').slice(-2), `the engine keeps the page's two lines (in ${reading(read)})`);
  }
});

test('a button that cannot be pressed is not a block of grey unless it is green or red when it can be', () => {
  // From 063. A button that cannot be pressed was a block of grey whichever its style. Of a filled one that reads right: next to its
  // green the grey says off. Of an outline one — the colour of its card and a line of half a pixel at 360 wide — it was the other way
  // round: what could be pressed looked like text and what could not like a button. Read on the 057 build's pictures: “上一页” (can) beside
  // “下一页” (cannot) on the first page of the battle help and the other way on the last; “‹ 上一份” / “下一份 ›” of one archive; and on
  // a loadout the grey blocks of the steppers that cannot be pressed made a bar down a column. Such a button keeps the fill it has
  // when it can be pressed, loses its outline and has its label muted. The harness does not run the page's helper of buttons (it keeps
  // the place, the style and whether a button can be pressed), so the helper is taken from the page's source and run here on every
  // button of every checked screen, with the colours as names; the whole of what it draws is asked: fill, outline, the colour of the label.
  const source = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const helper = /\n  private button\(([^\n]*)\) \{\n([\s\S]*?)\n  \}\n/.exec(source);
  assert.ok(helper, 'the page draws its buttons with one helper');
  const draw = new Function('C', stripTypeScriptTypes(`function button(${helper[1]}) {${helper[2]}\n}`) + '\nreturn button;')(new Proxy({}, { get: (_, key) => `#${key}` }));
  const state = control => {
    const drawn = { rects: [], texts: [] };
    draw.call({ rect: (...args) => drawn.rects.push(args), text: (...args) => drawn.texts.push(args), hits: [], layer: { name: control.layer } },
      control.id, control.label, control.x, control.y, control.w, control.h, control.run, control.style, control.enabled, 24);
    // From 065: the layer the button is drawn on goes with it (the harness keeps it from 065), and the width of the outline is asked too.
    // From 066: a button with a frame draws two rectangles — the frame of C.edge, then the paper of the button over it; the count is asked.
    return [drawn.rects[0][4], drawn.rects[0][6] ?? null, drawn.texts[0][4], drawn.rects[0][6] ? (drawn.rects[0][7] ?? 2) : null, drawn.rects.length];
  };
  const help = [0, 1, 2].map(at => screen(snapshots.won, { tab: 'network', modal: 'battle-help', battleHelpPage: at }));
  assert.deepEqual([state(help[0].controls.get('battle-help-prev')), state(help[0].controls.get('battle-help-next')), state(help[2].controls.get('battle-help-prev')), state(help[2].controls.get('battle-help-next'))],
    [['#paper', null, '#muted', null, 1], ['#edge', null, '#ink', null, 2], ['#edge', null, '#ink', null, 2], ['#paper', null, '#muted', null, 1]],
    'the pages of the battle help: the one that cannot be pressed is muted and has no outline, the other is in ink; neither is grey');
  // Every button of every checked screen, as its style and whether it can be pressed say it must be drawn.
  const FILL = { primary: '#green', danger: '#red', plain: '#light', secondary: '#paper' }, counted = { off: 0, outlined: 0, grey: 0, panel: 0, page: 0 };
  for (const [name, view] of [...[...textScreens()].map(([name, view]) => [name, view]), ...help.map((view, at) => [`network battle help ${at + 1}`, view])]) {
    for (const [id, control] of view.controls) {
      if (!control.style && control.label === undefined) continue;          // a place of the map, the input of a code: not a button
      const style = control.style ?? 'secondary';
      assert.ok(style in FILL, `${name}: ${id} has a style of the page (${style})`);
      // From 066: an outline button that can be pressed has a frame of C.edge under its paper on the paper panel of a dialog (two rectangles,
      // no stroke), and elsewhere the stroke of C.line two units wide.
      const panel = control.layer === 'Overlay', pressed = style === 'secondary' && control.enabled, frame = pressed && panel;
      const outline = pressed && !panel ? '#line' : null;
      const expected = control.enabled ? [frame ? '#edge' : FILL[style], outline, style === 'primary' || style === 'danger' ? '#paper' : '#ink', outline ? 2 : null, frame ? 2 : 1]
        : style === 'primary' || style === 'danger' ? ['#deded3', null, '#ink', null, 1] : [FILL[style], null, '#muted', null, 1];
      assert.deepEqual(state(control), expected, `${name}: ${id} (${style}, ${control.enabled ? 'can' : 'cannot'} be pressed)`);
      if (!control.enabled) { counted.off++; if (style === 'secondary' || style === 'plain') counted.outlined++; else counted.grey++; }
      if (pressed) { if (panel) counted.panel++; else counted.page++; }
    }
  }
  // 414 of them an outline: the pages of a help and of an archive, “自动”, the merge and the split of a squad, the steppers of a loadout.
  assert.deepEqual(counted, { off: 625, outlined: 414, grey: 211, panel: 128, page: 925 }, 'the buttons that cannot be pressed on the checked screens: how many, how many of them an outline, how many a filled one; and from 065 the outline buttons that can be pressed, on the panel of a dialog and elsewhere (from 066 the first is a frame drawn as a fill)');
});

test('the note over the map of a region stands on a backing of paper that fits its lines and is over nothing', () => {
  // From 064. The note — the description of a region in lines of the page’s own, or that the region is ours — stood over the mountains
  // and the trees of the map’s corner and was hard to read: “云谷开疆：先修农田，” with its first line at the map’s top edge and the
  // other two across a tree; one line (“苍岳州已全境归附。”) in the middle of a box of three (read on the 063 build’s pictures). It is
  // drawn on a backing of paper, 264 wide and as high as its lines, at the corner of the map; its box is as high as its lines.
  const NOTE = box => box.layer === 'Page' && box.x === 44 && box.y === 552 && box.color === '#deep';
  const maps = [...textScreens()].filter(([, view]) => view.texts.some(NOTE));
  assert.ok(maps.length >= 6, `${maps.length} maps carry the note`);
  for (const [name, view] of maps) {
    const note = view.texts.find(NOTE), lines = note.value.split('\n');
    const backing = view.rectangles.find(box => box.layer === 'Page' && box.x === 36 && box.y === 548 && box.w === 264);
    assert.ok(backing, `${name}: the backing of the note`);
    assert.deepEqual([backing.fill, backing.h, note.w, note.h, note.size], ['#paper', lines.length * 28 + 8, 266, lines.length * 28, 20], `${name}: paper, as high as the note’s lines; the note in a box of as many`);
    // Drawn just under it: nothing of the page is between the two (no mountain or tree over the backing).
    const between = [...view.rectangles, ...view.polygons, ...view.circles, ...view.lines].filter(shape => shape.layer === 'Page' && shape.order > backing.order && shape.order < note.order);
    assert.deepEqual(between, [], `${name}: nothing between the backing and the note`);
    for (const read of READINGS) {
      const size = drawnSize(note.value, note.w, note.h, note.size, note.lineHeight, read[1]);
      assert.deepEqual([size, wrappedLines(note.value, size, note.w, read[1])], [20, lines], `${name}: drawn at 20, its lines as the page wrote them (in ${reading(read)})`);
    }
    // Inside the map (24, 542, 732 × 366), and over no control: the hit area of a place of the top row begins at 307, the backing ends at 300.
    assert.ok(backing.y >= 542 && backing.y + backing.h <= 908, `${name}: inside the map`);
    for (const control of view.controls.values()) {
      assert.ok(control.x + control.w <= backing.x || control.x >= backing.x + backing.w || control.y + control.h <= backing.y || control.y >= backing.y + backing.h, `${name}: the backing is over no control (${control.id})`);
    }
  }
});

test('the switch between the troops and the supplies of a loadout is a pair in the middle of its row, not two headers as wide as the columns', () => {
  // From 064. Each of the two was as wide as the column under it and began where it begins, and read as that column’s header —
  // “兵种” over 粮食、石料、银两 while the supplies were shown (read on the 058 build’s pictures by a reader that looks at pictures
  // only, its first finding of the local game; still on 063’s). They are 248 wide now with 16 between them, the pair as far from
  // the left side of the page as from the right (110): over the edge of no column.
  const views = [...textScreens()].filter(([, view]) => view.controls.has('loadout:army') && view.controls.has('loadout:resources'));
  assert.ok(views.length >= 6, `${views.length} screens carry the switch`);
  for (const [name, view] of views) {
    const army = view.controls.get('loadout:army'), supplies = view.controls.get('loadout:resources');
    assert.deepEqual([army.x, army.y, army.w, army.h, supplies.x, supplies.y, supplies.w, supplies.h], [134, 646, 248, 120, 398, 646, 248, 120], `${name}: a pair in the middle of the row`);
    assert.deepEqual([army.x - 24, 756 - (supplies.x + supplies.w), supplies.x - (army.x + army.w)], [110, 110, 16], `${name}: as far from the left side of the page as from the right, 16 between the two`);
    assert.ok(army.w < 356 && supplies.w < 356, `${name}: narrower than a column of the grid under it (356)`);
    assert.ok((army.style === 'primary') !== (supplies.style === 'primary') && [army, supplies].every(button => button.enabled), `${name}: one of the two is the page shown, and both can be pressed`);
  }
});

test('on the card of an empty archive the progress is a line of its own, in ink, and the hint under it a text of two lines', () => {
  // From 064. The progress and the hint were one text of three lines — of one colour and one spacing — and read as one sentence:
  // “本次进度 0/42 拿下最后一个据点后，自动保存…” (read on the 058 build’s pictures by a reader that looks at pictures only;
  // still on 063’s). The progress is a line of its own now, in ink; the hint is a text of two lines under it, in the colour of a hint.
  const HINT = '拿下最后一个据点后，\n自动保存本次资源、军队、建筑和政策。';
  const views = [...textScreens()].filter(([, view]) => view.texts.some(box => String(box.value).startsWith('本次进度 ')));
  assert.ok(views.length >= 1, `${views.length} screens carry the card of an empty archive`);
  for (const [name, view] of views) {
    const progress = view.texts.find(box => String(box.value).startsWith('本次进度 ')), hint = view.texts.find(box => box.value === HINT);
    assert.match(progress.value, /^本次进度 \d{1,2}\/42$/, `${name}: the progress alone on its line`);
    assert.ok(hint, `${name}: the hint under it, a text of its own`);
    assert.deepEqual([progress.color, progress.x, progress.w, progress.align, progress.h, progress.size], ['#ink', 60, 660, 'center', 35, 25], `${name}: the progress, in ink, on a line of its own`);
    assert.deepEqual([hint.color, hint.x, hint.w, hint.align, hint.h, hint.size, hint.y - (progress.y + progress.h)], ['#muted', 60, 660, 'center', 70, 25, 12], `${name}: the hint in two lines, a gap of 12 under the progress`);
    for (const read of READINGS) {
      const drawn = drawnSize(HINT, hint.w, hint.h, hint.size, hint.lineHeight, read[1]);
      assert.deepEqual([drawn, wrappedLines(HINT, drawn, hint.w, read[1])], [25, HINT.split('\n')], `${name}: the hint at 25, its lines as the page wrote them (in ${reading(read)})`);
      assert.equal(drawnSize(progress.value, progress.w, progress.h, progress.size, progress.lineHeight, read[1]), 25, `${name}: the progress at 25 (in ${reading(read)})`);
    }
    // No text and no control between the two: the progress is not read on with the hint.
    assert.deepEqual(view.texts.filter(box => box.order > progress.order && box.order < hint.order), [], `${name}: nothing drawn between the progress and the hint`);
  }
});

test('the line of an outline button that can be pressed on the paper panel of a dialog is a frame drawn as a fill — C.edge, three units, within the button, under its paper; on the page the stroke of C.line is as it was', () => {
  // From 065, from 066. On the page the paper of an outline button stands out of the colour behind it (1.14 to 1) and its stroke of C.line
  // (two units, 1.47 to 1) is enough. On the paper panel of a dialog nothing told a button from the panel but that stroke: two units are
  // three quarters of a pixel at 360 wide, a quarter of the colour in each of two pixels — 1.06 to 1 where it fell, and nothing at 390
  // wide — so “上一页” beside “下一页” when both can be pressed, the cancel of every dialog, the tabs of the ledger, the two choices of a
  // policy and “兵种：乡勇／点击切换” of the orders panel read as labels (read on the 057 build's pictures by a reader that looks at
  // pictures only, its n° 5 and n° 6; measured on 064’s). From 065 the line is C.edge (#ada797, 2.31 to 1 against the paper) and three
  // units wide: a pixel and a seventh at 360 wide. 065 drew it as a stroke, and on the pictures of its build the stroke was three fifths
  // of a pixel where the edge fell in the middle of a pixel and was not to be seen where it fell on the boundary of two (1.03 to 1 at
  // the bottom of the pager at 360 wide; 1.08 to 1 on every button at 390 wide), while the filled buttons beside were antialiased
  // exactly: the engine draws a thin stroke thin. From 066 the line is a fill: a rounded rectangle of C.edge the size of the button, the
  // paper of the button over it three units smaller on every side. A fill is antialiased by quarters of a pixel, so the frame holds its
  // three units (1.14 pixels at 360 wide, 1.50 at 390 wide) on every edge, wherever the edge of the button falls.
  const source = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  assert.match(source, /edge: '#ada797',/, 'the colour is in the page’s palette');
  assert.match(source, /radius = 0, stroke\?: string\) \{/, 'a rectangle’s stroke has no width of its own, as before 065');
  assert.match(source, /if \(stroke\) \{ this\.g\.strokeColor = this\.color\(stroke\); this\.g\.lineWidth = 2; this\.g\.stroke\(\); \}/, 'the rectangle’s stroke is two units wide');
  const code = source.replace(/^\s*\/\/.*$/gm, '');     // the page without its comments (the helper’s comment names the colour and the stroke of 065 too)
  assert.equal([...code.matchAll(/C\.edge/g)].length, 1, 'C.edge is named once in the code of the page: in the helper of buttons, nowhere else');
  assert.equal([...code.matchAll(/\bedge\b/g)].length, 2, '“edge” twice in the code of the page: its palette and the helper of buttons');
  assert.match(source, /const outlined = style === 'secondary' && !faded;\n    const frame = outlined && this\.layer\?\.name === 'Overlay' \? 3 : 0;\n    if \(frame\) this\.rect\(x, y, w, h, C\.edge, 12\);\n    this\.rect\(x \+ frame, y \+ frame, w - 2 \* frame, h - 2 \* frame, fill, 12 - frame, outlined && !frame \? C\.line : undefined\);/,
    'the helper of buttons: the frame of C.edge the size of the button on the panel of a dialog, the paper of the button over it smaller by the frame; the stroke of C.line elsewhere');
  const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const against = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  assert.deepEqual([Math.round(against('#ada797', '#fffaf0') * 100) / 100, Math.round(against('#d8d1bd', '#fffaf0') * 100) / 100, Math.round(3 * 640 / 1688 * 100) / 100, Math.round(2 * 640 / 1688 * 100) / 100, Math.round(3 * 844 / 1688 * 100) / 100, Math.round(2 * 844 / 1688 * 100) / 100],
    [2.31, 1.47, 1.14, 0.76, 1.5, 1], 'C.edge against the paper, C.line against it; three units and two at 360×640 and at 390×844, in pixels');
  // The helper, as the page has it, on the buttons that made the change: each within its rectangle on the panel of its dialog — the
  // frame of C.edge the size of the button, its corners by 12; the paper of the button over it, three units in, its corners by 9; its label in ink.
  const helper = /\n  private button\(([^\n]*)\) \{\n([\s\S]*?)\n  \}\n/.exec(source);
  const draw = new Function('C', stripTypeScriptTypes(`function button(${helper[1]}) {${helper[2]}\n}`) + '\nreturn button;')(new Proxy({}, { get: (_, key) => `#${key}` }));
  const drawnOf = (control, layer) => {
    const drawn = { rects: [], texts: [] };
    draw.call({ rect: (...args) => drawn.rects.push(args), text: (...args) => drawn.texts.push(args), hits: [], layer: { name: layer } },
      control.id, control.label, control.x, control.y, control.w, control.h, control.run, control.style, control.enabled, 24);
    return drawn;
  };
  const screens = new Map(textScreens());
  const SHOWN = [
    ['network battle help 2', ['battle-help-prev', 'battle-help-next']],
    ['network orders panel', ['battle-unit', 'battle-recruit-count', 'battle-surrender']],
    ['ledger home', ['ledger:region:0', 'ledger:region:1', 'ledger:region:2', 'ledger:region:3', 'ledger:region:4']],
    ['ledger last region', ['ledger:home', 'ledger:region:0']],
    ['policy open', ['policy:military', 'cancel-policy']],
    ['policy military', ['policy:civil', 'cancel-policy']],
    ['restart', ['cancel']], ['checkpoint', ['cancel-rewind']], ['network surrender', ['cancel-surrender']], ['march in progress', ['pause']],
  ];
  let shown = 0;
  for (const [name, ids] of SHOWN) {
    const view = screens.get(name);
    assert.ok(view, `${name} is among the screens of the scenarios`);
    for (const id of ids) {
      const control = view.controls.get(id);
      assert.ok(control, `${name}: ${id}`);
      const { x, y, w, h } = control;
      assert.deepEqual([control.style, control.enabled, control.layer], ['secondary', true, 'Overlay'], `${name}: ${id} is an outline button that can be pressed, on the panel of its dialog`);
      const onPanel = drawnOf(control, control.layer);
      assert.equal(onPanel.rects.length, 2, `${name}: ${id} on its panel draws two rectangles`);
      assert.deepEqual(onPanel.rects[0], [x, y, w, h, '#edge', 12], `${name}: ${id}: the frame, the size of the button`);
      assert.deepEqual(onPanel.rects[1], [x + 3, y + 3, w - 6, h - 6, '#paper', 9, undefined], `${name}: ${id}: the paper of the button over it, three units in, no stroke`);
      assert.equal(onPanel.texts[0][4], '#ink', `${name}: ${id}: its label in ink`);
      assert.ok(x + 3 <= onPanel.texts[0][1] && onPanel.texts[0][1] + onPanel.texts[0][5] <= x + w - 3, `${name}: ${id}: the box of its label is within the paper of the button`);
      for (const layer of ['Page', undefined]) {
        const elsewhere = drawnOf(control, layer);
        assert.equal(elsewhere.rects.length, 1, `${name}: ${id} were it on ${layer === 'Page' ? 'a page' : 'a layer unknown'}: one rectangle`);
        assert.deepEqual(elsewhere.rects[0], [x, y, w, h, '#paper', 12, '#line'], `${name}: ${id} were it on a page, as every outline button on a page is: the stroke of C.line`);
      }
      shown++;
    }
  }
  assert.equal(shown, 20, 'the buttons looked at one by one');
  // The tabs of the ledger are eight units from one another: the frame stays within the button, so two frames are eight units apart still.
  const tabs = screens.get('ledger home').controls;
  assert.equal(tabs.get('ledger:region:1').x - (tabs.get('ledger:region:0').x + tabs.get('ledger:region:0').w), 8, 'two neighbouring tabs of the ledger');
  // A button that cannot be pressed has no frame: one rectangle, no stroke, its label muted.
  const off = screen(snapshots.won, { tab: 'network', modal: 'battle-help', battleHelpPage: 0 }).controls.get('battle-help-prev');
  assert.deepEqual([off.enabled, drawnOf(off, off.layer).rects], [false, [[off.x, off.y, off.w, off.h, '#paper', 12, undefined]]], 'the previous page, where it cannot be pressed: no frame');
});

test('the amounts of the loadout page carry their thousands separator: the banner, the index line and the reasons', () => {
  // From 067. One number was written two ways on one page: the cards of the header and the lines “拥有 …” of the steppers write
  // “6,500” and “3,704” (from 058), and under them the banner of the budget wrote “军力价值 2429 / 4000”, the index line “基础战力
  // 1632”, and a reason that was not met “运输重量1388超过上限800。” (read on the 066 build's pictures: the archive of the online
  // run, 2,429 under 3,704 and 6,500). From 067 the page writes its five amounts with its f, and the module of the archives the six
  // of its three reasons with a grouped of its own; a day (第163日) and the seed of a scene stay as they are, as everywhere in the game.
  const page = readFileSync(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8'), module = readFileSync(new URL('../assets/Archives.ts', import.meta.url), 'utf8');
  const fmt = n => Math.floor(n).toLocaleString('en-US');
  // What the page and the module write.
  assert.match(page, /this\.text\(`载重 \$\{f\(assessment\.weight\)\} \/ \$\{f\(assessment\.weightLimit\)\}`, 44, 544, 26, C\.paper, 345, 'left', 40, true\);/, 'the label of the weight');
  assert.match(page, /this\.text\(`军力价值 \$\{f\(assessment\.value\)\} \/ \$\{f\(assessment\.valueLimit\)\}`, 390, 544, 26, C\.paper, 345, 'left', 40, true\);/, 'the label of the value');
  assert.match(page, /this\.text\(`\$\{indexText\} · 基础战力 \$\{f\(assessment\.power\)\}\\n上限为调试参数，非正式匹配标准`, 42, 584, 19, '#c5d2bd', 700, 'left', 48\);/, 'the index line');
  const rule = /^const grouped = .*$/m.exec(readFileSync(new URL('../assets/Rules.ts', import.meta.url), 'utf8'))[0];
  assert.deepEqual(module.split('\n').filter(line => line === rule), [rule], `the module of the archives groups by the rule of the digits, as the rules do (061): ${rule}`);
  for (const reason of ['行军粮草不足，至少需要${grouped(Math.ceil(troops / 2))}粮食。', '运输重量${grouped(weight)}超过上限${grouped(weightLimit)}。', '出征价值${grouped(value)}超过上限${grouped(valueLimit)}。'])
    assert.ok(module.includes('reasons.push(`' + reason + '`);'), `a reason with its amounts grouped: ${reason}`);
  assert.equal([...module.matchAll(/grouped\(/g)].length, 5, 'grouped is named at the five amounts of the three reasons, nowhere else');
  // Three drafts of one archive — those of the test of the line of reasons —, on the page as the harness draws it: each amount is what
  // the module gives, with its separator where it has one; no amount of four digits stands without it; the verdict is the module's.
  const setup = archived(), archive = setup.profile.archives[0], ready = setup.profile.loadouts[archive.id];
  const soldiers = { ...ready, army: { ...archive.army }, resources: Object.fromEntries(rules.RESOURCE_KEYS.map(key => [key, 0])) };
  const supplies = { ...ready, army: Object.fromEntries(rules.UNITS.map(unit => [unit.id, 0])), resources: { ...archive.resources } };
  const reports = [];
  for (const [name, draft] of [['a loadout that can be saved', ready], ['the whole army taken along', soldiers], ['every supply taken along', supplies]]) {
    const report = assessLoadout(archive, draft);
    reports.push(report);
    const drawn = screen(snapshots.won, { ...setup, archiveView: 'loadout', draft }).texts.filter(box => box.layer === 'Page');
    const labels = drawn.filter(box => /^(载重|军力价值) /.test(box.value)).map(box => box.value);
    assert.deepEqual(labels, [`载重 ${fmt(report.weight)} / ${fmt(report.weightLimit)}`, `军力价值 ${fmt(report.value)} / ${fmt(report.valueLimit)}`], `${name}: the banner`);
    const index = drawn.find(box => String(box.value).endsWith('上限为调试参数，非正式匹配标准'));
    assert.ok(index && String(index.value).startsWith(`第 1 / 1 份 · 第${archive.day}日统一 · 基础战力 ${fmt(report.power)}\n`), `${name}: the index line: ${index?.value}`);
    const verdict = drawn.find(box => box.x === 36 && box.y === 1156);
    assert.equal(String(verdict.value).replaceAll('\n', ''), report.ready ? '✓ 配置符合本地预算，可保存；不代表已进入对战。' : report.reasons.join('；'), `${name}: the verdict is what the module says`);
    for (const value of [...labels, ...report.reasons, `基础战力 ${fmt(report.power)}`])
      assert.equal(/\d{4,}/.test(value), false, `${name}: no amount of four digits stands without its separator: ${value}`);
  }
  // The three drafts make the test ask something: a weight, a value and a strength of four digits at least.
  for (const [what, amount] of [['weight', report => report.weight], ['value', report => report.value], ['power', report => report.power]])
    assert.ok(reports.some(report => amount(report) >= 1000), `a draft whose ${what} has four digits`);
  assert.ok(reports.some(report => report.weight >= 10000) && reports.some(report => report.value >= 10000), 'a draft whose weight and one whose value have five digits');
  // The widest lines keep their size, in every reading: a label of the banner with six digits and their two commas is drawn as the
  // label was without them, in its 345 (a label of 26 in its box of 40 is drawn at 27: a box with a line to spare has its text one
  // larger); the index line with the last of twenty-four archives, a day of five digits and a strength of five keeps its 19 in its
  // 700; the second line of the reasons with its three amounts grouped is one line in the 708 of the verdict.
  for (const read of READINGS) {
    const [, widths] = read;
    for (const [label, was] of [['军力价值 123,456 / 4,000', '军力价值 2429 / 4000'], ['载重 123,456 / 800', '载重 705 / 800']])
      assert.ok(drawnSize(label, 345, 40, 26, lineHeightOf(26, 40), widths) >= 26, `“${label}”: not under 26 (${reading(read)})`);
    assert.equal(drawnSize('军力价值 123,456 / 4,000', 345, 40, 26, lineHeightOf(26, 40), widths), drawnSize('军力价值 2429 / 4000', 345, 40, 26, lineHeightOf(26, 40), widths),
      `“军力价值 123,456 / 4,000”: drawn as the label was without its commas (${reading(read)})`);
    assert.equal(drawnSize('第 24 / 24 份 · 第12345日统一 · 基础战力 23,378\n上限为调试参数，非正式匹配标准', 700, 48, 19, lineHeightOf(19, 48), widths), 19, `the index line: 19 in 700x48 (${reading(read)})`);
    assert.equal(wrappedLines('运输重量12,345超过上限800。；出征价值123,456超过上限4,000。', 23, 708, widths).length, 1, `the second line of the reasons: one line in 708 (${reading(read)})`);
  }
});
