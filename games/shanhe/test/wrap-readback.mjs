// The texts whose wrapping is read back on a build by wrap-readback.py: every text box of the tested screens
// that wraps at the size the engine draws it at, in either font, or comes within two characters of its box's
// edge; the sentences the network reminder can show, the messages of a campaign, and the longest sentences a
// match's events can hold, each in the box that shows it. Written as JSON to the standard output with the
// widths of both fonts of text-fit.mjs, each text with the size the estimate draws it at and the lines the
// estimate makes of it, in each font.
//
//   node test/wrap-readback.mjs > boxes.json
//   python test/wrap-readback.py --port 43150 boxes.json reading.json [--font "Noto Sans SC"]
//
// The reading is of the estimate against the engine, in the font the browser of the reading draws in (the
// tool measures it on the page before it reads): a text the engine draws at another size, or breaks
// elsewhere, than the estimate says is listed there, not here.
//
// From 049: the sentences the rules write for a battle and for a policy, with every count of digits a campaign
// reaches, and the line of reasons and the index line of the archive editor. A text the page breaks at a mark is
// given with `marks` (the size and the width the page breaks it at): the readback hands it to the page's own atMarks
// on the build and reads what became of it there. A text a player can meet carries `met`. From 050 the note of the
// home card as the page lists it is taken whatever the width of its lines.
//
// From 055: the page breaks a text that wraps where atMarks breaks it, else by its clauses (byClauses), and the reminder of its band
// and of its panel of orders by its reminder(). The messages of the storage are taken whole, each with `clauses` ([the size, the width,
// the lines its box gives it]): the readback hands it to the page's own byClauses on the build. The reminder in the band and in the
// panel of orders comes with `reminder` (the width), for the page's own reminder(); on the archive views with `marks`, as before.
// From 056: the reason under the button of the server campaign — every sentence the reminder can show, in the box the page gives it there
// (684 by 110, 24 written) — comes with `note`, for the page's own connectNote().
import { readFileSync } from 'node:fs';
import { drawnSize, wrappedLines, lineWidth, FONTS, advance } from './text-fit.mjs';
import { lineHeightOf, snapshots, online, screen, clone } from './screen-harness.mjs';
import { textScreens, archived, feedbackMessages as MESSAGES } from './screen-scenarios.mjs';
import { campaignMessages } from './campaign-helper.mjs';
import { storageMessages } from './storage-messages.mjs';
import { SITES, REGIONS, UNITS, RESOURCE_KEYS, BUILDINGS, policyDescription } from '../assets/Rules.ts';
import { BATTLE_NODES } from '../assets/Battle.ts';

const boxes = new Map();
function take(value, size, lineHeight, width, height, where, flags = {}) {
  if (!String(value).trim()) return;
  // From 054: a text taken whole and the same text as the page breaks it at its marks are two entries.
  const key = `${value}|${size}|${lineHeight}|${width}|${height}${flags.marks ? '|at marks' : flags.clauses ? '|by clauses' : flags.reminder ? '|by reminder' : flags.note ? '|by note' : ''}`;
  const entry = boxes.get(key) ?? { text: String(value), size, lineHeight, width, height, where: [], ...flags };
  if (entry.where.length < 3 && !entry.where.includes(where)) entry.where.push(where);
  boxes.set(key, entry);
}
const shows = (value, size, lineHeight, width, height) => FONTS.some(([, font]) => {
  const drawn = drawnSize(value, width, height, size, lineHeight, font), paragraphs = String(value).split('\n');
  return paragraphs.some(paragraph => wrappedLines(paragraph, drawn, width, font).length > 1 || lineWidth(paragraph, drawn, font) > width - drawn * 2);
});
for (const [name, view] of textScreens()) {
  for (const box of view.texts) {
    if (!String(box.value).trim()) continue;
    if (shows(box.value, box.size, box.lineHeight, box.w, box.h)) take(box.value, box.size, box.lineHeight, box.w, box.h, name);
  }
}
// The band of the network reminder, the notice, the line of the orders panel and the one under the map.
const band = online(snapshots.firstRegion, { tab: 'home', netError: MESSAGES.netError }).texts.find(box => box.layer === 'NetworkError');
const notice = textScreens().find(([name]) => name === 'world long notice')[1].texts.find(box => box.layer === 'Notice');
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const page = read('../assets/ShanheGame.ts'), client = read('../assets/NetworkClient.ts');
const literals = argument => [...argument.matchAll(/'([^']*)'/g)].map(([, text]) => text);
const sentences = new Set([
  ...[...page.matchAll(/this\.netError = ([^;]*?);/g)].flatMap(([, assignment]) => literals(assignment)),
  ...[...client.matchAll(/new Error\(([^;]*?)\);/g)].flatMap(([, argument]) => literals(argument)),
  // From 056: the sentence of a command whose result is not known is the client's, kept in a name of its own.
  ...[...client.matchAll(/^export const \w+ = '([^']*)';$/gm)].map(([, text]) => text),
].filter(text => /[一-鿿]/.test(text)));
for (const text of sentences) take(text, band.size, band.lineHeight, band.w, band.h, 'network reminder');
// From 054. The page breaks the reminder itself in each of its three boxes — the band, the panel of orders, the archive views — and the
// notes of the units on the army page. Each sentence is taken in each box as the page asks of it (the size and the width read from the
// page's source, the box from the tested screens): with `marks` on the archive views, where the readback hands it to the page's own
// atMarks on the build; from 055 with `reminder` — the width — in the band and in the panel of orders, for the page's own reminder().
// The sentence whole in the band stays above, for the estimate.
const reminders = new Map();
for (const [name, view] of textScreens()) {
  if (!/^network reminder(?: in the orders panel| on the archive editor)? \d+$/.test(name)) continue;
  const box = view.texts.find(box => box.layer === 'NetworkError');
  reminders.set(`${String(box.value).replaceAll('\n', '')}|${box.w}`, { ...box, name });
}
const askedAt = (pattern, width) => [...page.matchAll(pattern)].map(([, size, at]) => [Number(size), Number(at)]).find(([, at]) => at === width);
const askedOf = (pattern, width) => [...page.matchAll(pattern)].map(([, at]) => Number(at)).find(at => at === width);
if (reminders.size !== 3 * sentences.size) throw new Error(`the tested screens hold ${reminders.size} reminders in their boxes, not three for each of the ${sentences.size} sentences`);
for (const text of sentences) for (const [where, kind] of [['in the band', 'network reminder'], ['in the orders panel', 'network reminder in the orders panel'], ['on the archive views', 'network reminder on the archive editor']]) {
  const box = [...reminders.values()].find(box => box.name.startsWith(`${kind} `) && String(box.value).replaceAll('\n', '') === text);
  const marks = askedAt(/this\.atMarks\(reminderText, (\d+), (\d+)\)/g, box.w), reminder = askedOf(/this\.reminder\(reminderText, (\d+)\)/g, box.w);
  if (!(marks || reminder)) throw new Error(`the page does not break the reminder itself in a box ${box.w} wide`);
  take(text, box.size, box.lineHeight, box.w, box.h, `network reminder as the page breaks it ${where}`, { ...(marks ? { marks } : { reminder }), met: true });
  // From 056. The reason under the button of the server campaign, where the page stands before it is connected: every sentence given to the page's own connectNote on
  // the build — the box read from the tested screens that draw them there —. A player meets there what the way to a connection ends with: what connect() of the client
  // throws, and what the methods it asks throw for it; the rest are drawn by the tests alone, and are met nowhere there.
  {
    const connect = textScreens().find(([name]) => name === 'network connect reason 1')[1].texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 1200);
    const thrownIn = name => {
      // From its line — a method of the class, two in, or a function of the module — to the brace that closes it, at the same depth.
      const start = client.search(new RegExp(`^ *(?:private )?(?:async )?function ${name}\\(|^  (?:private )?(?:async )?${name}\\(`, 'm'));
      if (start < 0) throw new Error(`the client has no method ${name}`);
      const depth = client.slice(start).match(/^ */)[0].length, end = client.indexOf(`\n${' '.repeat(depth)}}\n`, start);
      if (end < 0) throw new Error(`the end of ${name} is not found`);
      return [...client.slice(start, end).matchAll(/new Error\(([^;]*?)\);/g)].flatMap(([, argument]) => literals(argument));
    };
    const onTheWay = new Set(['connect', 'call', 'restorePending', 'decodePending'].flatMap(thrownIn));
    // … and the page's own sentence where what a connection ends with is not an Error, read from the page's source where it catches the way to a connection.
    const fallback = page.match(/private async connectOnline\(\)[\s\S]*?this\.netError = error instanceof Error \? error\.message : ('[^']*');/);
    if (!fallback) throw new Error('the page does not say what it shows where a connection fails otherwise');
    onTheWay.add(literals(fallback[1])[0]);
    if (onTheWay.size === 0) throw new Error('nothing is read of what the way to a connection ends with');
    for (const text of sentences) take(text, connect.size, connect.lineHeight, connect.w, connect.h, 'the reason under the button of the server campaign', { note: true, met: onTheWay.has(text) });
  }
}
const unitMarks = askedAt(/this\.atMarks\(unit\.description, (\d+), (\d+)\)/g, 318);
for (const unit of UNITS) take(unit.description, 22, lineHeightOf(22, 62), 318, 62, 'the note of a unit on the army page', unitMarks ? { marks: unitMarks, met: true } : { met: true });
// Every message the storage can hand the page, in the box the page gives it: the band of a failed save on a page;
// the same on an archive page for what a save fails with (a load that ended unreadable leaves no archive to select);
// the notice. From 055 each is taken whole with `clauses` — [the written size, the width, the lines its box gives it,
// its height in its line heights] —: the readback hands it to the page's own byClauses on the build, as the page does
// where it draws it (a message of one line is left as it is there).
const { atOpening, ofASave, notice: ofTheNotice, met } = storageMessages();
const canMeet = message => [...met.atOpening, ...met.ofASave, ...met.notice].includes(message);
const boxOf = (state, setup, layer) => screen(state, setup).texts.find(box => box.layer === layer);
const linesOf = box => Math.round(box.h / box.lineHeight);
for (const [messages, state, setup, layer, where] of [
  [[...atOpening, ...ofASave], snapshots.firstRegion, { tab: 'home' }, 'SaveWarning', 'the warning of a failed save'],
  [ofASave, snapshots.won, { tab: 'archives', archiveView: 'loadout', ...archived() }, 'SaveWarning', 'the warning of a failed save on an archive page'],
  [ofTheNotice, snapshots.firstRegion, { tab: 'home' }, 'Notice', 'a notice of the storage'],
]) for (const message of messages) {
  const box = boxOf(state, { ...setup, [layer === 'Notice' ? 'toast' : 'saveError']: message }, layer);
  take(message, box.size, box.lineHeight, box.w, box.h, where, { clauses: [box.size, box.w, linesOf(box)], met: canMeet(message) });
}
for (const message of campaignMessages.filter(message => !/^(攻克|未能攻克)/.test(message))) take(message, notice.size, notice.lineHeight, notice.w, notice.h, 'notice of a campaign message');
const far = BATTLE_NODES.map(node => node.name).sort((a, b) => b.length - a.length)[0];
for (const sentence of ['A1补给中断，战力降；30秒起损耗。', '西前营招募5攻城车，编为A3。', `A1撤回${far}。`, `A1前往${far}。`, 'A1拆分出A3。', 'A1并入A3。', `A1抵达${far}。`, 'A1已全军覆没。', `我方占领${far}。`, `西芦苇渡—${far}交锋。`, '战斗结束：我方落败。']) {
  const text = `999秒 · ${sentence}`;
  take(text, 28, lineHeightOf(28, 120), 620, 120, 'the line of the orders panel');
  take(text, 24, lineHeightOf(24, 48), 716, 48, 'the line under the map');
}
// From 050. The note of the home card as the page lists it when it has more reasons than its four lines (listedNote):
// the change of the version, taken whatever the width of its lines — the tested screens leave it out, as none of its
// lines now wraps or comes near the edge of the box. Both forms of the rules, short of the reserves too and short in
// stock alone; in every snapshot with the stock as it is, spent, and spent with every reserve collected, for every
// building the route can still raise: a player meets the note whenever a cost cannot be paid.
for (const [label, base] of Object.entries(snapshots)) for (const [stock, spent] of [['as it is', ''], ['stock spent', 'stock'], ['reserves spent', 'all']]) {
  const state = clone(base);
  for (const key of RESOURCE_KEYS) {
    if (spent) state.resources[key] = 0;
    if (spent === 'all') for (const source of Object.values(state.ledger.sources)) source.remaining[key] = 0;
  }
  for (const building of BUILDINGS) {
    if (state.construction || state.buildings[building.id] >= building.maxLevel) continue;
    const box = screen(state, { selected: building.id }).texts.find(box => box.layer === 'Page' && box.x === 48 && box.y === 1190);
    if (/^来源不足：|库存不足，可采补足：/m.test(box.value)) take(box.value, box.size, box.lineHeight, box.w, box.h, 'the note of the home card as the page lists it', { met: true });
  }
}
// From 049. The sentences the rules write for a battle — their own words, as assets/Rules.ts writes them —, with
// every count of digits a campaign reaches: a strength to five digits (23,378 is what a campaign built up by rule
// actions forecasts against the capital), a defense to four, losses to three, a place of three characters and the
// capital of four; each in the box that shows it, as the page breaks it there: the report in its dialog (636 wide,
// 25), and behind a day of one, three, four and five digits as an entry of the chronicle (665, 24). The entries of a
// policy, composed as choosePolicy composes them. The line of reasons of the archive editor (708, 23) as the page
// composes it from what assessLoadout finds wrong with a draft — the whole army taken along, or every supply —. The
// index line of the editor, two lines of the page's own, with one, nine, ten, twelve and twenty-four archives and
// days of three, four and five digits. A day of five digits is one no campaign is likely to reach.
const names = SITES.map(site => site.name), longest = [...names].sort((a, b) => b.length - a.length)[0];
const grouped = amount => String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',');   // from 061: as the rules write an amount
const sentenceOf = (name, won, attack, defense, losses) => `${won ? '攻克' : '未能攻克'}${name}，战力${grouped(attack)}对${grouped(defense)}，损失${grouped(losses)}。${won ? '战利品已入库，溢出不保留；请安抚属地。' : '未获得战利品，可休养征兵后再战。'}`;
const reports = [];
for (const name of [names[0], longest]) for (const won of [true, false]) for (const attack of [99, 999, 9999, 23378]) for (const defense of [55, 999, 8044]) for (const losses of [9, 99, 526]) {
  const sentence = sentenceOf(name, won, attack, defense, losses);
  reports.push(sentence);
  for (const day of [5, 157, 1000, 12345]) take(`第${day}日 · ${sentence}`, 24, lineHeightOf(24, 68), 665, 68, 'an entry of the chronicle that tells of a battle', { marks: [24, 665], met: day <= 1000 });
}
for (const sentence of reports) take(sentence, 25, lineHeightOf(25, 70), 636, 70, 'the report of a battle in its dialog', { marks: [25, 636], met: true });
for (const region of REGIONS) for (const policy of ['civil', 'military']) for (const day of [5, 157, 1000, 12345])
  take(`第${day}日 · ${region.name}施行${policy === 'civil' ? '民生' : '军备'}政策。${policyDescription(policy)}`, 24, lineHeightOf(24, 68), 665, 68, 'an entry of the chronicle that tells of a policy', { marks: [24, 665], met: day <= 1000 });
const setup = archived(), archive = setup.profile.archives[0], ready = setup.profile.loadouts[archive.id];
const editor = (extra, draft) => screen(snapshots.won, { ...setup, ...extra, archiveView: 'loadout', draft });
const soldiers = { ...ready, army: { ...archive.army }, resources: Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0])) };
const supplies = { ...ready, army: Object.fromEntries(UNITS.map(unit => [unit.id, 0])), resources: { ...archive.resources } };
for (const draft of [soldiers, supplies]) {
  const box = editor({}, draft).texts.find(box => box.layer === 'Page' && box.x === 36 && box.y === 1156);
  // What the page draws there is the line as atMarks broke it; the reading is of the line before, as the page gives it
  // atMarks — the breaks the page made are taken out (it puts none elsewhere than between two characters).
  take(box.value.replaceAll('\n', ''), box.size, box.lineHeight, box.w, box.h, 'the line of reasons of the archive editor', { marks: [23, 708], met: true });
}
// The archive of the fixture under another identity and another day, as the archive module accepts one.
const archiveAt = (at, day) => ({ ...archive, campaignId: `test-${at}`, id: `local:test-${at}`, day, finalState: { ...archive.finalState, day } });
for (const [count, day] of [[1, 162], [9, 999], [10, 162], [12, 1000], [24, 12345]]) {
  const archives = Array.from({ length: count }, (_, at) => archiveAt(at, day)), chosen = archives.at(-1);
  const box = editor({ profile: { archives, loadouts: { [chosen.id]: ready }, selectedArchiveId: chosen.id } }, { ...soldiers, archiveId: chosen.id })
    .texts.find(box => box.layer === 'Page' && String(box.value).includes('上限为调试参数'));
  take(box.value, box.size, box.lineHeight, box.w, box.h, 'the index line of the archive editor', { met: day <= 1000 });
}
process.stdout.write(JSON.stringify({
  fonts: Object.fromEntries(FONTS.map(([font, widths]) => [font, Object.fromEntries(widths)])),
  boxes: [...boxes.values()].map(entry => {
    const paragraphs = String(entry.text).split('\n');
    const estimate = ([, font]) => {
      const drawn = drawnSize(entry.text, entry.width, entry.height, entry.size, entry.lineHeight, font);
      return { drawn, estimated: paragraphs.map(paragraph => wrappedLines(paragraph, drawn, entry.width, font)) };
    };
    return { ...entry, ...Object.fromEntries(FONTS.map(font => [font[0], estimate(font)])) };
  }),
}));
