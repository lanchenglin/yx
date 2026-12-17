# 062 — working notes (2026-12-15)

What 062 is: one thing read on the 058 build's pictures by the readers that look at pictures only. A small change, the light way throughout.

## The change

- **amounts** — the note under the button of the home card writes its amounts with their thousands separator: “木材库存不足：需405，现有96，可采17,944；”. The three sentences of the rules (`budgetWarning`, `assets/Rules.ts`) use `grouped`, from 061: the cost over the storehouse, short of stock and reserve together, short in stock alone. The page reads the digits back (`listedNote`: its regular expression takes an amount with its separator for one) and writes what a resource is short of as the page writes every amount (`f`). Numbers are still written close to the words that measure them: the reader's other remark was not taken.
- Not done on purpose: the garrison number in a map's name tag (“未通路 · 4193”). Measured: with the separator it is 145.9 wide in Noto Sans SC (149.0 with its Latin part wider by five percent) in a tag 144 wide; in Arial it would fit (134.2). The game is played in Noto Sans SC.

## Files (four)

`assets/Rules.ts`, `assets/ShanheGame.ts`, `test/pages.test.mjs` (the strings it pins, the shape of a note, its helper that writes an amount as the rules do), `test/rules.test.mjs` (one test: the three sentences on the first day).

## What was asked (second making; the outputs in `logs/`)

- development copy: rules 37/37, pages 54/54.
- control (the rules and the page of 061 with the tests of 062): rules 36/37 (the new one), pages 52/54 (41 the note as the rules write it, 45 the list by itself).
- ungrouped (the rules of 061): rules 36/37; pages 53/54 (41).
- regex (the page of 061): rules 37/37; pages 50/54 (25 the rule of wrapped text, 34 the note through a campaign, 41, 45 — its regular expression does not know the separator, so every listed note falls back to one paragraph).
- strict (tsc exit 0), `node --check` of the readback tool (exit 0; the tool was not changed), the driver self-check (exit 0).

## Makings

1. first (17:42–17:48): the change script's three old lines of the rules carried six spaces of indentation where the rules carry four (nothing was written: the script stops before it writes); a trial with the rules and the page changed and the tests not yet changed showed the three tests that pin the note (34, 41, 45); then a replacement that was meant for two strings matched one (the second ends with a full stop, not a semicolon) and the script stopped halfway through the development copy.
2. second (17:48–17:51): all as intended. Asked at 17:51.

## Not done (the light way)

- the mutation list; the trial build; the rehearsals; the local 360×640 and default-size drivers and the window driver; the online runs; the readback of wrapped text on the build (the lists the page makes for four resources or more are measured in the page tests only: the campaign's route never has four resources short); the pictures were not compared picture by picture with 061's — what was compared is every text the driver read on the 83 screens (below).

## Run numbers

527 the public session probe of the switch; 528 the smoke of the shell; 529 the campaign (390×844). Next: 530. Next build: 063. The baseline of 063: `/tmp/shanhe-space-062/dev/game` (= the workspace after the landing).

## Build, landing, switch (the outputs at the root and in `logs/`)

- built once: Creator exit 36, 17:54:05 to 17:55:12. 32 files in the export; only the game's script bundle differs from 061's export.
- landed 17:56:05: the 59 files of the baseline were 061's in the workspace; the development copy differs in the four files; after the landing the workspace is the development copy, file for file; 257 of 257 on the workspace.
- switched: the two containers of 061 stopped 17:56:14, the two of 062 answer 17:56:16; no connection on either entrance before stopping. Read back 32 lines: the ten files both entrances serve are the export's bytes; the three old previews 200; without a credential 401/401; the public session probe (527, 43146 only) 503 — the main store is full, no identity made.

## After the switch (17:56:26 to 18:03:38)

- shell 528: passed, 11 checks.
- campaign 529 (390×844): passed, 153 checks, 83 screens; none retaken, no text shrunk; the smallest size drawn is 19.
- The note as drawn on the 062 build, read from the receipts: `home-upgraded` — “需要议事厅2级。／木材库存不足：需405，现有96，可采17,944；／石料库存不足：需135，现有56，可采13,994。”; `save-refused` — “…需405，现有144，可采18,436；…需135，现有69，可采13,991。”; three lines as before, drawn at 23 as before.
- Every text the driver read on the 83 screens was compared with the 061 run (526), screen by screen in the order of the run (`logs/receipt-diff-529-against-526.txt`, tool `scratch/compare-receipts.py`): 81 screens the same, the two above different in that one text each. Texts holding five or more digits in a row: 2 on 061's run, 0 on this one — in what the driver read on its route; that is not every number the game can write.
- In the pictures (`scratch/redlines.py`): the three lines sit on the rows 604–613, 618–629 and 633–643 before and after; the two lines that gained a separator are 3 pixels longer at 390 wide (252 → 255; 258 → 261; 252 → 255). Seen: `home-upgraded.png`, `save-refused.png` whole, and the crops `review/note-before-after.png`, `review/note-before-after-save-refused.png`.
