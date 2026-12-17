# 064 — working notes (2026-12-15)

What 064 is: three small things of the page's layout, found by the two readers that look at pictures only (their reports are among the evidence of 060), each looked at again on the 063 build's pictures and in the source before anything was made. A small change, the light way throughout.

## What was looked at first, and what was left

Read with the 063 build's pictures (run 533 of the campaign, 390×844) and the source:

- **left, on purpose**: the instructions dialog (its five paragraphs: the line spacing measured on the picture is that of the other multi-line texts of the game, about two fifths of an em between the lines — the reader's “行距很紧” is a matter of taste); the explanation and the cost line of the army cards (broken where they are so that “占1” does not end a line, and the cost in two lines after a separator); the card of an annexed place (the empty room under its last line is the height the tactics take on a place not yet taken, so the button does not move when a place is taken); the notice band of the online battlefield (the action button over the right end of the band is how the band is made; nothing of its text is covered on the pictures).
- **taken** (below): the switch of the loadout, the note over the map, the card of an empty archive.

## The change

- **switch** — on the loadout of an archive “兵种” and “补给” were two buttons each 356 wide at the left and the right of the page, exactly over the two columns of the grid under them (the same x, the same width), and read as the headers of those two columns: “兵种” over 粮食、石料、银两 while the supplies were shown (the campaign reader's n° 2, “很显眼”; the same two buttons are on the archive editor of the online game). They are 248 wide now with 16 between them, the pair in the middle of the row (110 from each side of the page). The hit areas follow (the drivers tap by id).
- **backing** — the note at the corner of a region's map (the description of the region in lines of the page's own, or that the region is ours; 266 wide, written at 20) stood over the mountains and the trees of the map: its first line at the map's top edge, the others across a tree (the campaign reader's n° 19; measured on the 063 pictures: the lines' ink in rows 556–627 of the three, of a single line in 584–601 — one line in a box of 86 is drawn in the middle of the box, at 21). It is drawn on a backing of paper (`C.paper`, radius 10) at (36, 548), 264 wide and as high as its lines (28 each, 8 more), and its box is as high as its lines at (44, 552): drawn at 20 always now, one line at the top of the box. The hit area of a place of the top row begins at 307; the backing ends at 300.
- **card** — on the card of an empty archive the progress and the hint were one text of three lines, of one colour and one spacing, and read as one sentence: “本次进度 0/42 拿下最后一个据点后，自动保存…” (the campaign reader's n° 31). The progress is a line of its own now, in ink and bold (25, a box of 35); the hint is a text of two lines under it (25, muted, a box of 70 at 742). The text shown when the save is broken is as it was.
- What asks it: three tests at the end of `test/pages.test.mjs`; the pins of the test of the map's note (its box found at 552, as high as its lines, drawn at 20 — it was 86 and 21 for one line or two); one entry of the test of the texts the page breaks (the hint is found by its first words, two lines, and left to the engine it ends “策。”).
- Not changed: the rules, the protocol, the server, the drivers, the drivers' self-check.

## Files (two)

`assets/ShanheGame.ts` (the two buttons of the loadout; the note of the map and its backing; the card of an empty archive), `test/pages.test.mjs` (three tests, two lines of two older tests and their pins).

## Makings

1. first (about 20:08–20:14): the change written by the script at one go — the five copies made, the questions asked: the development copy 37/37 and 58/59 (the test of the texts the page breaks: I had pinned the ending of the hint as “政策。”, as it was when the hint was the end of a text of three lines; in its own box of two lines the engine's filling ends it “策。”), the control 54/59, the three copies with a part left out as meant.
2. second: nothing new — the mending of the script was written in a heredoc whose assertion failed (the anchor was not found), and the command chain went on to remake and to ask with the script as it was. The same readings as the first. Mended with the edit tool, then:
3. third (20:15–20:18): the development copy 37/37 and 59/59; the control 54/59 (tests 26, 51, 57, 58, 59); “switch” left out 58/59 (58); “backing” left out 57/59 (26, 57); “card” left out 57/59 (51, 59). Strict, the syntax of the readback tool and the drivers' self-check exit 0; the whole suite on the development copy 262/262 (20:18:25).

## Run numbers

534 the public session probe of the switch; 535 the smoke of the shell; 536 the online run (and its fault directory); 537 the campaign (390×844). Next build: 065. The baseline of 065: `/tmp/shanhe-space-064/dev/game` (= the workspace after the landing).

## Built, landed, switched, run (2026-12-15)

- **The build** (20:18:50–20:19:58): passed (Creator 36). The export has 32 files; against the 063 export only `./assets/main/index.js` differs (9029e3f1… → f6fa79d3…).
- **The landing** (20:21:46): before anything was touched, the 59 files of the base were 063's in the workspace; the development copy had changed the two files; after, the workspace is the development copy file for file (59 files); the whole suite on the workspace 262/262; the drivers' self-check and the check of the icons pass.
- **The switch**: no connection on either entrance before stopping; the rehearsal `--read-only` read and compared the two commands that start the containers anew; 20:21:57 the two containers of 063 stopped, 20:21:59 the two of 064 answer (`shanhe-online-dev-064`, `shanhe-online-fresh-064`; the data directories unchanged). Read back 32 lines: the ten files each entrance serves are the export byte for byte (20 `same`), the three historical previews 200, 401/401 without a bearer, the public session probe (run number 534, the main preview alone) 503 — the main library is full, no identity was made. The second entrance was not probed for a session.
- **After the switch** (20:22:29–20:34:21, on the main preview 43146; the drivers of the tree, the export 064's):
  - 535, the smoke of the shell: 11 checks.
  - 536, the online driver, `--full --identity-storage-fault`, 360×640 with touch: 139 checks, 31 screens, no text shrunk (the smallest 19); six screens were taken twice (the labels changed across the picture, as in the runs before). The two players are the two test identities the run 512 of 057 left; the identity card was seen through a container of its own on 43147 (`shanhe-fault-dev-536`: the same export, a new data directory `/tmp/shanhe-fault-authority-536`), stopped when the run was over, its data directory kept.
  - 537, the game driver through all 42 sites, 390×844: 153 checks, 83 screens, none taken twice, no text shrunk (the smallest 19). The texts of 62 of the 83 screens are those of 533 (the campaign of 063), one for one; the other 21 differ in the two things drawn otherwise: the card of the empty archive (one text of three lines drawn at 26 is two texts drawn at 25), and the note of the maps where it is one line or two — drawn at 21 before, at 20 now (`logs/campaign-texts-against-063.txt`). The note of the first region in three lines is the same text at the same size (20).
- **Measured on the pictures** (`scratch/measure-after.py`, asked of 063's pictures and of 064's alike: `logs/measure-of-063.txt`, `logs/measure-after.txt`; and before anything was made, `scratch/measure-before.py` → `logs/measure-before.txt`), in the page's units (twice the picture's):
  - the note of the map: no box of paper behind it before; now one of columns 36–297 and rows 548–639 for three lines (the backing is drawn 36–300 × 548–640), of rows 548–583 for one line (drawn to 584). The ink of three lines was in 558–573, 584–601, 612–627 and is in 558–573, 586–601, 614–629; of one line was in 584–601 (the middle of a box of three) and is in 558–569 (the top of the box). The map begins at row 542 and column 24.
  - the card of an empty archive: one grey text in rows 714–737, 746–769, 778–801 (the pitch 32); now the progress in ink in rows 702–723 and the hint in grey in rows 750–769, 784–805.
  - the switch of the loadout: the green button of columns 400–755 and the paper one of columns 24–379 (rows 646–765); now the green one of columns 398–645 and the paper one of columns 134–381 — each was as wide as a column (356), each is 248 now.
- **Seen with a player's eye** (`review/`, the same crop before and after, enlarged, six pairs; the facts in `logs/eye-064.json`): the note of the map in three lines and in one; the card of an empty archive; the switch of the loadout on the local page and on the online archive editor, on its page of the troops and on that of the supplies.
- **The time**: from the making of the working folder (19:53) to the end of the runs (20:34) 41 minutes; the looking at the readers' findings and at the pictures that chose the three things took the eight minutes before.
- **Left as it is, on purpose**: the annexed place's card keeps the room of the tactics (so its button does not move when a place is taken); the notice band of the online battlefield has its action button over the right end of the band; the instructions dialog keeps its line spacing.
