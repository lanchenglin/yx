# 054 — working notes

Started 2026-12-06 06:30, from 053's checked staged copy (`stage/game`, 59 files, = `/tmp/shanhe-space-053/checked-stage.sha256`;
`stage-now.sha256`). 053 is accepted and written down (`/tmp/shanhe-space-053/NOTES.md`): both entrances on the 053 build, the records
and the memory updated, nothing committed.

## The plan

The first candidate of PROGRESS.md's next round: the screenshots as a player would read them, the desktop half included. 052's desktop pictures (65 of
run 391) and the window driver's 7 were read by a reviewer that saw the pictures alone during 053; its report (translated) is
`/tmp/shanhe-space-054/review-desktop/REPORT.md` and, in the tree, `games/shanhe/evidence/online/room-input-053/review-of-052-desktop/`. It
has seventeen candidates, F1 to F17. The 053 build draws every local screen as 052 does (127 pictures byte for byte; only the room-code input
differs), so the candidates are read on 052's archived pictures and in the staged page of 053.

Each candidate is read again in an enlarged crop, by pixels and in the source before deciding whether to mend it. What is mended gets a rule of the
page with a self-check, a control before the fix, mutations, and the whole flow of a version (the staged copy from the last one's, the checks, the
build, the readings, the landing, the switch, the runs, the archive, the records, the memory).

## Findings so far (each: what was measured, where in the source, what it is)

- **F1 — the retry button over the notice card (home and battlefield).** Measured on `desktop-uncertain-action-restored.png` (1280x900, scale
  416/780): the card runs from design 21 to 759, the green button from 557 to 739, the row of buttons under it from 24 to 756. So 19 design units of
  card show to the right of the button (10 px, with the rounded corner), and the button's right edge stands 16 units short of the row's. Source:
  `ShanheGame.ts` 494–497 — `this.rect(20, 1320, 740, 120, C.paper, 10)`, the text in a box 508 wide from 36, and
  `this.button('network-retry', '重试/同步', 556, 1320, 184, 120, …)`. The card is a backing band for both, by design; what is off is the right edge.
  The same notice has two other shapes: in the panel of orders (486–489) a card 72..708 with the text and a “重试” button 510..700 inside it; in the
  archive views (490–492) text alone in a card, and the page's second action becomes the retry (red, 508..756 at 1292: lines 1226 and 1280).
  A defect, small. Likely mend: the button 556..756 (200 wide), its right edge on the row's, 4 units of card to its right as under the row.

## Next

- The other sixteen candidates read the same way (two readers in parallel: the geometry ones and the wording ones), then what to mend is decided.

### The geometry reader's result (received 06:49; its notes `verify/geometry/NOTES.md`, crops `c-*.png`, trial patches `verify/geometry/trial/`)

- **The brief I gave it was wrong about the small window.** I had written that the 360x640 pictures fit the sheet by width (360/780 = 0.4615). They fit it by height: 640/1688 = 0.379147, the strip 296 px wide between two margins of 32 (x = 32.13..327.87). The reader measured it and said so. Read again in the receipts of 053 (`input-053-*-receipt.json`, `scale`): touch 0.3791 (margin 32.15), desktop 0.5332 (margin 432.05), phone 360x800 0.4615 — that one fits by width. My F1 reading above was on a desktop picture and stands (416/780 against 415.88/780).
- **F4 — every resource card's third line touches the card's bottom edge. Defect, certain, on every screen.** Read again by me (`verify/main/edge.py` on `desktop-battle-a-start.png` and `touch-battle-a-start.png`): the card is `rect(x, 176, 140, 100)`, its bottom edge row is 147 on the desktop picture and 104 on the small one; on both, the foot of “+54/日” is drawn in that very row (16 and 19 columns that are neither card nor page nor a blend of the two). The reader's line that the ink “falls past the edge … on touch (row 105)” is more than I read: row 105 is pure page on my reading; the ink reaches the edge row and no further. Source 516–519: icon `x + 17, 195`, name `x + 40, 187` (h 31.5), number `x + 12, 217, …, 40`, rate `x + 5, 255, …, 26` — the rate's box is 255..281, five units past the card's bottom (276). Nothing clips it; the stack was never centred. Mend: the four constants 8 up (icon 187, name 179, number 209, rate 247): the three boxes then lie 3 inside the card at top and bottom (179..210.5, 209..249, 247..273); by the reader's ink model the label's ink is 9 below the card's top and the rate's foot 6.4 above its bottom, the icon's apex 4 below the top. −7 would centre the ink (5 above, 5.4 below) and leaves the boxes 4 / 2. Decided: −8, for the pixel rows it leaves clear at 360x640 (6.4 units = 2.4 px against 2.0).
- **F5 — the archive banner's third line rides its bottom edge. Defect, small.** The reader measured on five desktop and four touch pictures: banner `rect(24, 542, 732, 96)`; the two-line box `42, 588, …, 48` ends at 636, two units above the banner's bottom; its ink 615.2–634. Mend: the two titles 548 → 544 (lines 1235–1236) and the line 588 → 584 (1241): 9 above and 8 below by the ink, the gaps between the lines unchanged. `pages.test.mjs:1860-1861` pins `[42, 588, 700, 48, 19, 24]` and `:1868` `[[548, 40], [548, 40]]`: both change with it.
- **F10 — the notice on a battlefield touches the row of orders above it and the footer under it. Defect, small, from 052's placement.** Bar 1374..1442: the orders end at 1374, the footer begins at 1442 — no pixel row of page between, on either side. Mend (the reader's): on a battlefield the bar is 60 high at 1378, its text box at +2: four units (2.1 px desktop, 1.5 px touch) clear above and below. `pages.test.mjs:351` pins `[32, 1374, 716, 68]`. The page has no slack for more: 412..1442 is 120 + 502 + 6 + 120 + 4 + 84 + 6 + 120 + 68.
- **F9 — a road runs through the strength marker. Confirmed; polish.** The vertical roads food–home, home–iron, pass–camp, camp–ford on both sides pass behind the marker of the upper place (8 of the places), `Battle.ts` 136–141; roads are drawn first (1135), the name has an opaque pill (1141), the marker is bare bold text (1149). Seen in `c-f9-homea-desktop.png`. Mend if taken: a backing the colour of the panel, as wide as the marker's text plus 12, drawn just before it. Not a 132-wide backing: it would erase the road between the two places and leave only stubs.
- **F3 (bottom row's marker near the panel's edge), F14 (score banner on the map panel), F15 (map content high), F17 (card paddings): numbers hold; the layout has no slack and F3 pulls against F15. Leave.** F16: the left block is set with the logo — taste, leave; the right block's inset (45 against the logo's 30) is a taste-level asymmetry — left too, recorded.
- The reader ran trial patches on copies (`trial/patch.py`; copies `trial/f4`… `trial/all`) with the page and battle tests: each alone 88/88, with the three pinned expectations updated.

### The wording reader's result (received 06:58; its notes `verify/wording/NOTES.md`, crops and scratch copies there)

- It found the brief's touch conversion wrong too (the same correction).
- **F6 — an amount left at the end of a line, the word after it on the next: three places, not two.** “创建或加入6” / “位码房间，…” (the first tip of the battlefield help, line 912), “完成42” / “点，…” (the card of the identity, 963) and — not in the report — “占1” / “军额，…” (the note of the 攻城车 on the army page, `Rules.ts:93`, drawn at 769). Reproduced by me with the estimator on the staged copy (`scratch/scans/lines.mjs`): all three. The engine's tokens are a run of digits or one character, so nothing glues “6” to “位”.
- **F7 — the retry red in the two archive views, green in its other three places: the same action everywhere** (`retryServer`, 340–349). Written `'danger'` from the start in 033, where the band's retry was made `'primary'` in the same patch; no reason recorded. Red elsewhere: the attack (711), the confirmations of a surrender (872), of a restart (884) and of a rewind (903).
- **F11 — the reminder broken by the engine's filling; and in the boxes no screen drew it in, four sentences left one character alone** (estimator, reproduced by me: `scratch/scans/marks.mjs`): in the 406 box “连接中断，正在重连；共享战场继” / “续。” and three more; in the 708 box “…浏览器存” / “储。”. The page's atMarks at the drawn size (26, 26, 21) mends the reviewer's three and the orphans.
- **F8 — thousands separators: taste.** Left for the next version (with the five-digit caveat: a caption of 104 could not hold “拥有 11,600”).
- **F12 — three worth a break by hand:** the note of the supplies (“载重与军” / “力价值。”), the card of an empty archive (“建筑和” / “政策。”), the line of the lobby (“可再” / “次约战。”). The rest taste.
- **F13 — the body lines of the window notice stand left of the title by 16–19 design units: the engine centres a line by its advance width, and each body line ends with a full-width mark whose ink fills the left of its cell.** The engine's design, not a layout fault. Left for the next version.

### The scope of 054, decided 07:10

Taken: F4, F5, F1, F10, the card of a finished match under the reminder (candidate ②), F9, F7, F11, F6 (three places), F12 (three texts), the capitals while a code is typed (candidate ⑪, by the engine's own `InputFlag.INITIAL_CAPS_ALL_CHARACTERS` — read in edit-box-impl.ts `_updateInputType`, which sets text-transform on the web — not by patching the style), the exit status of the shell and window drivers and the self-check's line for a file that is not there (candidate ⑤). Left for the next version: F8, F13, F16, the wraps of the battle help, the error line at 965, the design-level items of the report's fifth section. F3, F14, F15, F17: left as they are.

### The patch so far (`src/patch.py`, tried on copies under `scratch/dev` by `scratch/fresh.sh`)

- 13 changes to the page (the twelve above and, found while trying: **the reminder in the orders panel had a box 406 wide, where the longest sentence of the network client, of fifty characters, took four lines at 26 and was shrunk to 23** — no screen had drawn it there; the box is 470 and the retry 126; and that sentence's semicolon, with which the engine's filling began a line in the wider box, is a full stop now), the harness (fill of a rectangle, style of a button, the input flag and the HTML input's type and text-transform as the engine keeps them, htmlInputOf reading them), the scenarios (the reminder in the orders panel and on the archive editor for all 31 sentences, a battlefield and a finished match with the reminder, the summary of the archives with it, a notice during a match), the page tests (five new rules at the end of the file, each asking itself first; the notice of a finished match, the rule of a wrapped text, the engine's HTML input and the index line read further; faultsOf reads an amount off what follows; assertAtMarks asks paragraph by paragraph), and the two fixtures of the battle tests that run the network page from its source (the helper of the reminder; the page's measure).
- On the development copy (`scratch/dev-*.tap`): pages 45/45, archives 21, archive-storage 29, battle 48, rules 35, network-client 27, storage 17. The server tests and the whole suite in a container are not run yet.
- Wrong turns on the way, kept here because they are the kind to recur: the patch was first written in parts and spliced by a one-off script that wrote before it compiled, so it ran twice and doubled a block (taken out again; the one-off and the parts are under `superseded/`); `overlapSize` gives a width and a height and no place; the page's background is a shape too and holds every text, so a self-check of “not held” has to name the card; the rule of an amount off what follows fired on the index line, whose first line ends with its amount because the page breaks it there — so the rule is asked paragraph by paragraph; `\\n` written for `\n` in the battle part.

### The tools patch (`src/patch-tools.py`, tried on the development copy by `scratch/fresh.sh`, which now applies both patches and runs the self-check and the list of the readback)

- **The ink is read once.** `ink_pixels_of` keeps the loop that was `ink_of`'s (the paper, the fifth darker, the three CSS pixels of the edge); `ink_of` gives the middle as it did, `ink_span_of` (from 054) the width and the height. Chosen over a second copy of the loop: the two mutation anchors of 053 on that loop (`int((side + (inset …`, `< paper * 0.8]`) are met once in each driver again, and a mutation of them is asked of both readings.
- **Capitals while a code is typed.** `HTML_INPUT` reads `textTransform`; the online driver keeps `span` with every reading of the ink and asks one check more (`the code shows in capitals while it is typed`, 276 → 277); the probe types `SAMPLE.lower()` and keeps its reading under `capitals` (its exit status is not changed by it). `capitals_faults(shown, typed, transform)` with `CAPITAL_OFF = 2`.
- **The tolerance is two CSS pixels, not one as I had meant to write it.** Read again on the pictures of 053 by the same reading (`scratch/scans/span.py`): with capitals on both sides — the probe of 053 typed capitals — the engine's input and the page's label stand **1.00** CSS pixel apart in width at 1280x900 (66.17 against 65.17) and **1.00** in height at 360x640 (9.01 against 10.01), a third at 360x800 at 3 (11.35 against 11.68). One pixel would have sat on the edge. With small letters drawn as typed it is 7.01 at 360x640 (41.06 against 48.07) and 9.03 at 1280x900 (55.14 against 64.17; the height 14.04 against 13.03). Two leaves a pixel of room on one side and five on the other.
- **An amount off what follows** in the three drivers' `wrapped_faults`, in `wrap-readback.py`, and in the self-check: eight cases more, and one of 053's cases changed — the capital note “须占全部42” / “点。” is of the same kind and is read now (`found([lone…], [cut…])`).
- **The exit status of the shell and the window drivers**: `raise SystemExit(0 if receipt['status'] == 'passed' else 1)`. Canary on a port nobody listens on (43159): the patched drivers leave 1, those of 053 leave 0.
- **The self-check** says `no-such-driver.py: there is no such file (…)` in one line and leaves 1, where it stopped on a traceback.
- **The readback list** (`wrap-readback.mjs`, 1235 → 1341 texts): each sentence of the reminder three times more, as the page asks its atMarks of it in each of its three boxes (`marks` read from the page's source, the box from the tested screens: 31 × 3), and the four notes of the units (4). A text taken whole and the same text at its marks are two entries from now on (the key of `take`). The tool's last line says “an amount off its measure or off what follows”.
- On the development copy: the self-check passes on the seven tools (`wrapped_faults` 31 lines, `ink_span_of` the 11 pictures, `capitals_faults` 15 readings; kept: local 7, online 15, window 3, probe 11, shell 6, readback tool 3); pages 45, archives 21, archive-storage 29, battle 48, rules 35, network-client 27, storage 17; `wrap-readback.mjs` runs.

### Read again before the flow

- **The new rule replayed before it was let loose.** `scratch/scans/amounts.mjs` on every text box of the tested screens: 053's page three (the three of F6), the patched page none. On the lines the engine really drew in the reading of 053 (`wrap-reading-noto.json`): the same three, and **a fourth place no picture had shown** — the notice of the storage “新建战役已取消，原档案与当前进度未更改：统一档案上限为24” / “份，不会自动删除。”. The notice is not broken by the page (the toast is given to the engine as it is); mending it is to break every notice after its marks, a change of its own — **left for 055**, with the toasts. The four other hits of the replay are the page's own breaks between two paragraphs (“本次进度 7/42” / “拿下…”, the index line, two more), which the rule does not read, paragraph by paragraph.
- **The control before the fix** (`scratch/control-dev`: 053's page, everything else of 054): pages 10 of 45 fail — the engine's HTML input (6), the notice of a finished match (7), no text shrunk (17: the reminder of fifty characters in the box of 406), the rule of a wrapped text (25), the index line (40), and the five new rules (41–45); every other file passes.
- **The list of 053 against the patched copy**: five anchors moved with the page (the index line 588 → 584, the two labels 548 → 544; the recorder's rectangle, which keeps its fill from 054), and two would have been met twice — the panels under the map (one helper now, `paintedUnderTheMap`, read by the rule of the finished match and by the two readings of 054) and the readback tool's line of the amounts (the finding of 054 says what the line before ended with).
- Wrong turns, the kind to recur: the patch read every tool from the path of the last one (`for path in paths.values()` had left `path` behind the comprehension — caught by a line of its own that no two tools are of one length); an anchor written from memory without the `}` that ends the engine's script and without the rest of a comment's line (caught by the count, before anything was written); a name pattern without its `?` (caught by the list's own count of the reminders).

### Next

`mutate.py` of 054 (the list of 053 whole with its five anchors moved, the mutations of 054 added, asked whole on the development copy first), `checks.sh` and `verify-checks.py`, then the checks on the staged copy, the build, the readings, the landing, the switch, the runs, the pictures read by pixels, the archive, the records, the memory.

### The flow scripts (`src/make-flow.py` writes them from 053's; `src/make-mutate.py` writes `mutate.py` from 053's; `checks.sh` and `verify-checks.py` are written for 054)

- Runs: static 409–414 (the shell, 360x640, the default size, the window driver, the campaign twice) on the temporary static service of the 054 export (43150); the probes of the input on the 053 export and on the 054 export at three windows (43154); the control of the online driver 415 on the 053 export (43146 and a fault container on 43147), resuming the contexts of 053's 407; the probe of a session at the switch 416; main 417–422 on 43146; online 423 (touch) and 424 (desktop) on the 054 export.
- `mutate.py`: 456 mutations — the 336 of 053 whole (five anchors moved: the index line 588 → 584, the two labels 548 → 544, the recorder's rectangle with its fill, the panels under the map by their helper) and 120 of 054: the page 43, the page tests 27, the recorder 7, the scenarios 6, the tools 31 (capitals_faults in the two drivers, the rule of an amount in three drivers and in the readback tool, what the online driver and the probe keep, the exit status of two drivers), the list of the readback 6. A check of its own for the list: `wrap-readback.mjs` is run in a container on the mutated copy, and a run that stops or a list that is not the staged copy's is seen. Every anchor is met once on the development copy.
- Asked of the self-check, since two rules keep the same line: what the readback tool must keep is the line that asks (`elif MEASURE_END.search(…)`), not the line that keeps; and the keys the two drivers keep of the engine's input are asked too (kept: local 7, online 16, window 3, probe 13, shell 6, readback tool 3).
- `checks.sh` has two canaries more: the self-check on `no-such-driver.py` (one line, exit 1) and the shell and the window drivers against 43159, a port nobody listens on (exit 1, `failed` in the receipt).
- Expected, written in `verify-checks.py`: the whole suite 242 (pages 45); before the fix 10 of 45 fail and they are the ten read on the development copy; strict's control at 588 and 595; 664 text boxes; the readback 1341 texts, 867 at a mark, 734 a player can meet, 13 the note; against 053's list 97 more with marks and 29 without, 4 notes of the units, 10 sentences read whole of the screens and 6 texts fewer.
- In hand while this was written: the 120 new mutations asked on the development copy (`scratch/mutate-dev.out`), and a rehearsal of `checks.sh` on a stand-in root (`scratch/rehearsal/`, one mutation alone).

### After the first pre-run of the mutations on the development copy (337 to 456 on the old development copy)
- 118 of 120 were seen. Not seen: `347 the reminder in its band left to the engine` and `410 a match with a notice left out of the screens`.
- The first: the band's atMarks had no rule of its own (the rule of a wrapped text finds a lone last line or a line begun with a closing mark, and the engine's filling of
  the band left several characters on its last line while cutting a word). New rule at the end of the page tests: in each of the three boxes the text is what
  `atMarks(sentence, size, box.w)` makes of it (the sizes and widths read from the page: 26/470, 21/708, 26/508), and where atMarks leaves a sentence whole though it
  wraps, no mark has both its sides within a line (the page's own test of a mark, mirrored: six characters a side, more than two units of room). Pinned: 93 screens;
  per box [cut by the page, whole on one line, left to the engine] = orders panel [12, 12, 7], archive views [5, 26, 0], band [10, 16, 5]. It asks itself first
  (a cut sentence with its break taken out is found; with atMarks returning every text whole, a wrapping sentence is found by its mark). Its self-check found the
  helper written with `[...text].keys().filter(...)` — an iterator under node 22, whose `.length` is undefined (falsy): now `[...text].map((_, at) => at).filter(...)`.
- The second: a pin in the rule of the notice — the sweep must have `network match with a notice`, and it must be this battlefield. The pin failed: the screen under that
  name was the home page, with no room. **`onlineScreens()` returned no `field`**: the patch made textScreens take `field` of it, and took undefined. So the scenarios
  made of `...field` — the 31 in the orders panel, `network match with the reminder`, `network match with a notice` — had been drawn on the home page (online, no room)
  in every development run and in the rehearsal. The panel of orders is drawn the same there, so the readings of the reminder's box (84, 470…) and the list of the
  readback are unchanged (the list is byte for byte what the old development copy made). Fixed: `field` is returned by onlineScreens; rule 46 asks of each of the 93
  screens what it is (network + a battlefield + the orders panel; archives + no room; network + no room), and the rule of the retry's band asks the sweep for its
  battlefield with the reminder (a match in progress, network tab, no dialog). New mutation: `the field of a match not given to the sweep`.
- With real battlefields in the sweep, the rule of a card's bottom edge found the notice of a battlefield: its text had 2 under it in its band (56 in 60, two inside).
  The room between the orders (1374) and the footer (1442) is 68: three over the band, 62 for it from 1377, three under it, the text three inside it (it stays at
  1380 to 1436). So: not 60 at 1378 with four units around it, but 62 at 1377 with three. (Four over and under plus three inside needs 70: there are 68.)
- Left out on purpose: the text of a battlefield's notice one unit higher inside its band (three above it, four under it): no rule reads where a text begins in its card.
- The numbers now: page tests 46; the whole suite 243; the page as it was before the fix fails 11 (the eleven named in verify-checks.py); text report 663 boxes (664 while
  two scenarios were drawn on the home page); the list of the readback 1341 / 867 / 734 / 13, against 053's 97 more with marks and 29 without (11 whole, 13 as the page
  breaks them read of the screens: 9 of the orders panel, 2 of the band, 2 of the archive editor; 3 notes of the units; 2 worded otherwise), 20 fewer (4, 11, 5);
  strict passes; strict control (588,82) TS2322 and (595,115) TS2345.

### 08:53 — before the formal run ends
- The formal `checks.sh` (background shell `bt91gq7bj`, output `checks.out`) started 08:19; the mutation step (463) runs about 10 seconds a mutation and should end near 09:40.
- The judge was asked of a stand-in (`scratch/rehearsal2/`) made of the second development copy's real outputs (bare node) and a list-shaped file written from
  mutate.py itself (not a run): 22 of 25 steps as expected; the three not as expected are the stand-in's paths and its first line. So: 243 tests, 46 page tests, 11
  before the fix, strict and its control (588, 595), 663 text boxes, the readback 1341 / 867 / 734 / 13 and against 053's 126 more (97, 11, 13, 3, 2) and 20 fewer (4, 11, 5).
- The three readings of the input on the 053 export are taken (before the landing; `runs/input-probe-before-054-{touch,desktop,phone}`, `logs/input-probe.txt`):
  status read; while a code is typed the ink is 38.05, 52.14, 45.39 CSS pixels wide (small letters, as typed: text-transform none) and after, in capitals, 47.07,
  65.17, 56.73; `capitals.faults` = ["the engine's input draws what is typed"].
- Tools for after the runs: `src/picture-differences.py` (static|main|online: each picture against 053's of the same name; differing pixels by place, counted once a
  pixel; tried on a stand-in with two deliberate differences), `src/campaign-repeat.py`, `src/input-sheet.py`, `src/crop.py` (a place of a picture, enlarged, for
  reading as a player would), `src/tail-a.sh` (the build, the export against 053's, the static service on 43150, the reading on the 054 build, the three probes on
  the 054 export, the six local runs; it refuses until the checks have passed).
- `review/reminders-left-to-the-engine.txt`: the 12 places (5 in the band, 7 in the panel of orders) on the final patched copy, for the record and for 055.
- `src/draft-of-the-record.md`: the paragraphs of the record that do not depend on the runs.
- Not kept, said as it is: the three failing runs of the page tests on the second development copy (the iterator helper; the pin that found the scenarios on the home
  page; the rule of a card's bottom edge on the notice of a battlefield) were each overwritten by the next run; their messages are in the session's transcript only.

### 09:25 — the first formal run, kept whole; the checks run again
- The first formal run (08:19 to 09:24; `superseded/formal-run-1/`, with the patched staged copy it ran on as `stage-patched`): 22 of 25 steps as expected. The
  three not as expected are of one mutation: `128 the readback tool without the rule of the amount` (of 053's list) NOT SEEN by the self-check. Everything
  else as the stand-in said: 243 tests, 46 page tests, 11 before the fix, strict and its control, 663 text boxes, the readback 1341 / 867 / 734 / 13.
- The cause is in the tools patch: for the readback tool the self-check's list of what a tool must keep asked, in place of the line 053 asked
  (`result['amounts'].append({**record, 'line': line})`, which the mutation takes out), the line that asks (`elif MEASURE_END.search(…)`), on a wrong reading that
  the rule of 050 and the rule of 054 keep the same line (they do not: the second ends with `'after': …`). Mended in `src/patch-tools.py`: the line of 053 stays,
  the line of 054 is added. On a fresh copy (`scratch/dev3/`) both mutations by hand are said by the self-check, and all the 141 mutations asked of the
  self-check are seen (`scratch/mutate-dev3-drivers.out`, with `scratch/mutate-drivers-only.py`, a variant of the list made for the trial).
- Not done and to do from now: when a patch changes a tool, ask on a development copy the mutations of the lists before that concern that tool, not the new
  ones alone (the pre-runs of 054 asked 337 to 456 only).
- From the second run the mutation runner asks six at a time (`ThreadPoolExecutor(6)`; two until 053): each is a container of its own on a copy of the tree of its
  own, the machine has forty cores, and of the tests a mutation runs the server's alone are bound to time (one mutation runs them). The first run took 61
  minutes for its mutations; the list is the same 463 by name and anchor (`mutate.py c706ea91…`).
- `src/rerun.sh` (run in the background as `b256cqe8e`, output `logs/rerun-launcher.out`): moved the first run whole, put the staged copy back to 053's checked
  one (compared file for file), made mutate.py again, met every anchor once on `scratch/dev3/game`, started the second run at 09:24:52 (`checks.out`).

### 09:43 — waiting for the second run; what is ready for after it
- The second run: mutations 222 of 463 seen at 09:41:45, none unseen; expected to end near 09:57, the whole run near 10:00.
- `src/tail-a.sh` is chained behind it (a background waiter): it starts only if the last two lines of `checks.out` are `verify exit 0` and `checks.sh exit 0`;
  its own output is `logs/tail-a.out`, the launcher's `logs/tail-a-launcher.out`. The landing, the switch and the runs on the main preview stay by hand.
- Read again, the kind to recur: `scratch/patch-out2/game` is NOT the final copy — its `test/driver-check.py` is the first run's (the kept line of 050 replaced).
  The final is `stage/game` (= `scratch/dev3/game`, 59 files); patch-out2, dev2 and the first run's stage-patched differ from it in `test/driver-check.py`
  (dev2 and the control copy also in `test/pages.test.mjs` / the page). The workspace is still 053's, file for file (59 files).
- The verdict of a run is the tail of `checks.out` (the verifier prints to the stdout of checks.sh; there is no checks.log): the records read `checks.out`
  and `superseded/formal-run-1/checks.out`. The build record's time is UTC.
- Written for the record while waiting: `src/archive.py` (the local mode up to the readings of the input; the control, the local runs and the online mode wait
  for the receipts), `src/docs-054-part3.py` (the readings of the input), `src/docs-054-part5.py` (A, CAUSE, CHANGE, TESTS, TOOLS, MUT, CONTROL_T),
  `src/make-docs-054.py`. Not yet: the rest of part 2 (the reading on the build), part 3's local runs, part 4 (the online runs), part 6 (the four records).

### 09:50 — the second run, 24 of 25; the third run
- The second run ended 09:50:43: 24 of 25 steps as expected. Mutations 463 of 463 seen; tests, control, strict, the text report and the list as expected.
  The one not as expected is step 5, the canary of the exit status: its two lines said `exit 1` without `"status": "failed"`. The raw logs say why:
  both drivers stopped on `FileExistsError … canary/window` / `canary/shell` — the folders of the FIRST run's canary were still there (rerun.sh of
  09:23 moved the outputs by a list of its own that did not have them; checks.sh guarded a shorter list than the outputs it makes, so it did not
  stop). The exit status was 1 for the wrong reason (a traceback at `args.out.mkdir`). The judge read it from the raw output. tail-a, chained
  behind the run, refused to start (as it should).
- Mended, so that it cannot recur: `src/outputs.txt` — the one list of the 27 outputs of the checks; `checks.sh` reads it and stops before anything
  is done if one is there (its own stdout file `checks.out` excepted: the shell that starts it makes that), and stops at once if the canary does not
  say `exit 1 "status": "failed"` twice; `src/rerun.sh <n>` moves exactly that list when it keeps run <n> under `superseded/formal-run-<n>/`
  (and has `--move-only <root> <n>` to try the moving on a stand-in — tried on `scratch/rerun-dry-root/`: 26 moved, one said not there, none left).
- Two slips of mine in the new rerun, both harmless and kept: its first start stopped after moving `checks.out` alone (mv does not make the parent
  folders of the kept run; exit 3; the file was put back and the empty folder taken away — `superseded/rerun-launcher-of-run-2-stopped-after-one-file.out`);
  its second start kept run 2 whole and restored the staged copy, and then checks.sh refused its own output file, which the launcher had made
  (`superseded/rerun-launcher-of-run-2-kept.txt`, `superseded/checks-out-of-the-stopped-start-of-run-3.txt`). The third run was then started by
  hand (`checks.sh > checks.out`, background shell `bslb64ele`). The scripts of the first two runs as they ran: `superseded/scripts-of-the-first-two-runs/`.
- Lesson: a script that moves files is tried on a stand-in before it is let at the real folder (it was, the second time); and a list shared by two
  scripts has to name who may create what (the stdout file belongs to the launcher alone).
- The third run: expected to end near 10:20 (the mutations are 22 minutes of it at six at a time).
- 09:56 — run 3 is under way (started 09:54:3x; the canary said `exit 1 "status": "failed"` twice again; the mutations began near 09:55:30 and should end near 10:23,
  the run near 10:25). A waiter starts `tail-a.sh` if the run ends `verify exit 0` / `checks.sh exit 0` (its output `logs/tail-a.out`, `logs/tail-a-launcher.out`); the
  build, the readback, the three probes and the six local runs then take about twenty minutes more.
- For the record, changed while waiting: `docs-054-part1.py` reads three runs (the third as the checks of the version; the first two kept whole); `docs-054-part5.py`
  says three runs; `archive.py` keeps both earlier runs whole (the canary receipts found in the second run's folders are the first run's) and the scripts as they ran.
