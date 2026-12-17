# 060 — working notes (six small things a reader of the pictures found)

The light way, as 058 and 059. Times are of 2026-12-15.

## Where the six came from

- 14:55–15:40 two readers that looked at pictures only went through the screenshots of the 058 build (the campaign, 35 pictures) and of the 057 build (the online run, 68 small and 31 desktop). Their reports: `/tmp/shanhe-space-058/review/REPORT-campaign.md` (50 findings: 2 very plain, 31 to be made out, 17 of taste), `REPORT-online.md` (35: 1 very plain, 11 to be made out, the rest of taste). Everything taken up was read in the source first.
- Taken up, all in the campaign's pages: the heading of the ledger over its columns (very plain); the descriptions of the regions on their maps, left to the engine (words cut in two) and said on after the region is taken; the tents' flags under the name tags; the castle of a lost report drawn as ours; the reasons of a loadout in ink over the budget; the ledger's title speaking of unowned places after the land is unified.
- Read and found to be a misreading: the online reader's one “very plain” — the retry button over the reminder band on the home page is the band's own right end (the page draws the band with the retry's corners; `b-036.png` shows the band in paper, not deep); “详见 / 请见” for the header of a failed save (the labels of the three screens all say 详见).
- Read and left for a version of its own: the battle report's sentence without thousands separators (“战力7128对5766” under “7,128 / 5,766”) — one template in Rules.ts, but pages.test.mjs pins the line of the source and builds the sentence with a template of its own in three places, wrap-readback.mjs and driver-check.py in one each; the reasons in red on the home card (“可采17944”); the garrison numbers of the name tags of a map (“1950” under the card's “守军 1,950”); the “兵种 / 补给” buttons above the two columns of the loadout page, which read as the headings of the columns (a design question); the note of the rewind dialog (“…全部撤” / “回。”).
- 15:46:36 the working folder (`src/setup.sh`): the base is 059's development copy (59 files), the workspace is 059's file for file.

## The change (`src/dev-060.py`: the page and test/pages.test.mjs)

- notes: `regionLines(region)` — a method of the screen code, the six descriptions in lines broken after a mark —, drawn by the map in the box (44, 550, 266, 86) at 20; once every place of the region is ours the box says “青岚州已全境归附。” (the land unified: “四十二城已归一统。”).
- flag: `flag(x, y, own, height = 55)`; the tents of a map fly 34.
- castle: the report's castle takes the side that holds it (`won || !!battle?.won`).
- verdict: red where the loadout cannot be saved and is not locked.
- header: three texts, each in the box of its column (121/120 left; 249/170 and 445/235 right).
- title: “（含未占领地点）” while some place of the tab's scope is not ours.
- The tests of the pages: the test of the regions' descriptions written anew (the six drawn by the test itself where their regions are not ours; the third and the fifth among the screens of the scenarios, taken; the capital one place short of the land; the land unified), the test of the lines that leave a character alone reads the capital's three lines now, and four tests: no flag of a map under a name tag; the castle of a lost report is the enemy's; the reasons of a loadout in red; the heading of the ledger and its title. 48 → 52.

## The questions (`src/ask-pages.sh`, 16:05)

- The development copy 52/52. The control (the page of 059 with the tests of 060) 46/52 — exactly the six touched tests (25 and 26 to 30). The page without the flag and the castle 50/52 — 27 and 28. The page without the notes, the verdict, the heading and the title 48/52 — 25, 26, 29, 30.
- 16:06:19 strict `tsc exit 0`, the driver self-check `driver-check exit 0`.

## Mistakes of mine before the build (kept under *-before-* and logs/*-making*)

- The lines of the descriptions were a table of the page's module at first (`const REGION_NOTES`): the harness of the tests evaluates the screen code alone and gives it the module's names one by one, so every map failed (“REGION_NOTES is not defined”, 24 tests). Made a method of the screen code instead; the harness was not touched.
- “Each line leaves the box an em” did not hold for the one description drawn at 21 (twelve em in 266): the rule is half an em, which every line leaves in every reading since all its characters are a full em wide.
- The test drew the third and the fifth region from two scenarios of the list in which those regions are already taken: the page said so, as it should. The test draws the six itself now.
- One line in a box of three is drawn at 21 by the engine (a line to spare): the assertion asked for 20.
- A duplicated line after a replacement of a block of the test (seen before anything ran).

## The build, the landing, the switch, after it

- 16:07:07–16:08:16 one build, Creator 36, passed; 32 files, `./assets/main/index.js` alone differs from 059 (7d7659f7… → 5d54a702…).
- The rehearsal of the switch: the two containers of 059 are as they were made; the two commands are the two they must be.
- 16:09:10 landed: before, the 59 files of the base were 059's in the workspace; the development copy changed the two files; after, the workspace is the development copy; 253/253 (249 + 4); driver-check and the icons pass.
- 16:09:18 no connection on either entrance; 16:09:19 the two of 059 stopped, 16:09:22 the two of 060 answer.
- Read back 32 lines: 20 `same`, the three previews 200, 401/401, the one public session probe (run 520) 503 — the main library is full, no identity was made.
- 16:09:44–16:16:57 after the switch: the shell 521 (11 checks), the campaign 522 (153 checks, 83 screens, none retaken, smallest 19, nothing shrunk; 35 pictures).
- 16:19 a probe of its own (`scratch/region-maps-probe.py`, run 523): at the first day of a campaign the tab of each region is touched and the map pictured, for the description in its box — the campaign driver pictures a region's map only once it is taken (and the first and the capital before), so the four in between were not drawn by it. On the export: the six descriptions are drawn line for line as the page writes them, at 20 (the second region in two lines, at 21); the lines' widths as the engine measures them (200/180/100, 252/189.7, 200/160/140.6, 200/120.6/180.6, 240/140.6/140.6, and the capital's) are the estimator's to a decimal.
- Looked at (`review/`): the left half of the map of the first region taken, before and after (`map-left-before-after.png`); the castle of the lost report (`report-lost-before-after.png`); the verdict over the budget (`overbudget-verdict-before-after.png`); whole pages `finite-ledger.png`, `first-region-conquered.png`, `region-map-4.png`.

## Not done (the light way)

- No mutation list; no trial build; the suite was run on the workspace at the landing only; after the switch the shell, the campaign and the probe of the maps ran — the three other local drivers and the online runs did not (the online driver's server campaign draws these pages too).
- Left as it was, by choice: the banner of the loadout over its budget stays white — there is no red that reads on the deep green of the banner; the reasons under it are red now.
- Not done, candidates for later (each read in the source): the sentence of the battle report without thousands separators (one template in Rules.ts, pinned in pages.test.mjs — the line of the source and a template of the test's own in three places —, wrap-readback.mjs and driver-check.py); the reasons in red on the home card (“可采17944”); the garrison number of a name tag of the map (“4193” — the tag is 144 wide: with its separator “未通路 · 4,193” would not fit); the “兵种 / 补给” buttons above two columns of supplies; the note of the rewind dialog (“…全部撤” / “回。”).
