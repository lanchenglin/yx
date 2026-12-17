# 061 — working notes (2026-12-15)

What 061 is: three things read on the 058 build's pictures by the two readers that look at pictures only, and one comment of a test of 060 that was wrong. Small changes made one version, the light way throughout.

## The changes

- **sentence** — the sentence of a battle writes its three amounts with their thousands separator (`grouped` in `assets/Rules.ts`): “攻克玄京城，战力7,128对5,766，损失10。” while the line under it reads “我军战力 7,128 / 敌军 5,766”. The sentence is kept in the chronicle and in `lastBattle`, so the rules write it. The readback tool (`test/wrap-readback.mjs`) composes the same sentence: changed with it. No code parses the stored text (looked: only `text(entry, '纪事')` of the save validation).
- **card** — once the land is ours, the card of the capital says “山河帝都，天下之都；六州四十二地已归一统。” instead of “山河帝都，最强城防；占领全部四十二处地点才能统一。” (the description of the rules; the map's own sentence was set right in 060). The wording is mine, reversible.
- **rewind** — the confirmation of a rewind: a sentence to a line, made by `atMarks` at 25 in a box of two lines (620 × 70 at y + 206; the middle where the middle of the old 110-high box was). The engine's filling had cut “撤回” in two.
- the comment of the test “no flag of a map stands under a name tag” said the pennant begins 2 units under the tag; it begins 6 and 8 (read again when 060 was closed).

## Files (five)

`assets/Rules.ts`, `assets/ShanheGame.ts`, `test/pages.test.mjs` (the pin of the rule's source, the sentences of every count of digits, the entries of the chronicle, two tests of their own, the comment), `test/rules.test.mjs` (one test: a campaign played to its end), `test/wrap-readback.mjs` (its sentence).

## What was asked (third making; the outputs in `logs/`)

- development copy: rules 36/36, pages 54/54.
- control (the rules and the page of 060 with the tests of 061): rules 35/36 (the new one), pages 51/54 (31 the card, 32 the rewind, 45 the sentence).
- ungrouped (the rules of 060): rules 35/36; pages 53/54 (45).
- stale (the page of 060): rules 36/36; pages 52/54 (31, 32).
- strict (tsc exit 0), `node --check` of the readback tool (exit 0), the driver self-check (exit 0).

## Makings

1. first (16:58): the rewind text made at 25 in the old box of 110 — the rule of wrapped text said the engine draws it at 26 there and breaks its first line (“… 撤” / “回。”); the pin of the source had its backslashes eaten by a string of JavaScript; the test of the rules read the chronicle's latest eighty entries, of which nine tell of a battle.
2. second (17:07): the box of two lines; the pin mended; the battles read through the `observe` of the campaign helper (36 sentences). Left: the entries of the chronicle broken after the strengths — eleven with the separator, not six, and two of a place of three characters.
3. third (17:13): all as intended.

## Not done (the light way)

- the mutation list (nothing added, nothing run); the trial build; the rehearsals; the local 360×640 and default-size drivers and the window driver; the online runs — the online driver draws the same pages (the server campaign: reports, the chronicle, the rewind dialog, the capital's card) and its reading of a report's lines (`AT_MARKS`) matches the prefix only; not run on this build.
- the shortage note of the home card (“可采17944”): not touched. Its sentence is written by the rules and read again by the page (`listedNote`, a regular expression over the digits) and by thirty-odd assertions and three drivers: its own version.
- the reader's finding on the small screen (360×640, `player-a-unified`): the card of the capital cut “占领全部四” / “十二处地点才能统一。” — that was the card of a land already unified, the line the **card** change rewrites; it should be whole now (20 em at 22 in 688). Not seen on this build at that size: the online driver was not run. Of a capital not ours the verdict line (“优势明显 · 山河帝都，最强城防；占领全部四十二处地点才能统一。”, 20 in 688) is as the rules say it, one line.

## Run numbers

524 the public session probe of the switch; 525 the smoke of the shell; 526 the campaign (390×844). Next: 527. Next build: 062. The baseline of 062: `/tmp/shanhe-space-061/dev/game` (= the workspace after the landing).
