# 067 — working notes (2026-12-15)

What 067 is: one thing of the page's wording — the amounts of the loadout page (the 出征配置 view of the archives) carry their thousands separator. One number was written two ways on one page: the cards of the header and the lines “拥有 …” of the steppers write “6,500” and “3,704” (058), and under them the banner of the budget wrote “军力价值 2429 / 4000”, the index line “基础战力 1632”, and a reason that was not met “运输重量1388超过上限800。” (read on the 066 build's pictures: the archive of the online run 544). A small change, the light way throughout.

## What was measured first (22:54–23:10, before anything was changed)

- The candidates 066 left were each measured on the pictures and the receipts of the 066 build (`logs/before-the-change.txt`): the two grey lines beside “保存出征配置” stand ten design units from the button, as the second button of the row does in its two other states — left; the dark band between two rows of a battlefield is the notice of 3.5 seconds — left; the figure of the troops under a place of the map has four units over it and five under (rows 124 apart) — left for a version of its own, three tests and the reading of the driver hanging on it; the two small lines of the banner (19) — left, the size of the small type on a small screen being the user's question.
- **What was changed**: the five amounts of the page and the five of its three reasons. What stays as it is, on purpose: a day (第163日), the seed of a scene (场景 4242), the number of a version, and “拥有 11400” (058).

## The change

- **The page** (`dev-067.py`, the half `banner`): `载重 ${f(assessment.weight)} / ${f(assessment.weightLimit)}`, `军力价值 ${f(assessment.value)} / ${f(assessment.valueLimit)}` and `基础战力 ${f(assessment.power)}` in the index line. Nothing moves: the boxes, the sizes and the colours are as they were.
- **The module of the archives** (the half `reasons`): a `grouped` of its own, the line the rules have since 061 — `String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')` —, and the five amounts of the three reasons: “行军粮草不足，至少需要…粮食。”, “运输重量…超过上限…。”, “出征价值…超过上限…。”. The server says these three when it refuses a loadout: it reads the same module. Nothing branches on the words (asked of the sources of the page and of the server).
- **What asks it** (`test/pages.test.mjs`, 61 tests now): the pins of the line of reasons and of the index line are written for the grouped amounts (“上限4,000。”: the limit is an amount too); the test at the end (the 61st) asks the five lines of the source, the line of the module (equal to the rule of the rules) and its five uses, then three drafts of one archive on the page as the harness draws it — the banner, the index line and the verdict are what the module gives, and no amount of four digits stands without its separator —, and that the widest lines keep their size in every reading. The tests of the rules and the harness are as 066 left them.

## Files (three)

`assets/ShanheGame.ts`, `assets/Archives.ts`, `test/pages.test.mjs`.

## Makings

0. Three times on a scratch copy first (`scratch/trial-1-before`, `trial-2-before`, `trial-3`): the first 59/61 — two slips of my test: the limit of the value is an amount too (the page said “上限4,000。”, I had written “上限4000。”), and a regular expression of mine lacked a backslash before “(?!”, beside a count I had written as 7 for 5; the second 60/61 — I had asked 26 of a label that the engine draws at 27 (a box with a line to spare has its text one larger: measured on the 066 build, the labels of the banner are 27); the third 61/61, and the whole suite on it 264/264. The change itself was right the first time; the other tests were not touched.
1. **The making** (23:17–23:23): the development copy 37/37 and 61/61; the control (the page and the module of 066 with the tests of 067) 58/61 (tests 45, 46, 61); “banner” left out 59/61 (46, 61 — the pin of the index line and the new test); “reasons” left out 59/61 (45, 61 — the pin of the line of reasons and the new test). Strict, the syntax of the readback tool and the drivers' self-check exit 0; the whole suite on the development copy 264/264 (23:23:10).

## Run numbers

546 the public session probe of the switch; 547 the smoke of the shell; 548 the online run (and its fault directory); 549 the campaign (390×844). Next build: 068. The baseline of 068: `/tmp/shanhe-space-067/dev/game` (= the workspace after the landing).

## Built, landed, switched, run (2026-12-15)

- **The build** (23:23:30–23:24:36): passed (Creator 36). The export has 32 files; against the 066 export only `./assets/main/index.js` differs (5723f070… → 24b1a8d5…). In the bundle the three lines of the page give their amounts to the page's `f` (“军力价值 ”+Gt(d.value)+“ / ”+Gt(d.valueLimit)) and the reasons to the module's `grouped`.
- **The landing** (23:25:40): before anything was touched, the 59 files of the base were 066's in the workspace; the development copy had changed the three files and no other; after, the workspace is the development copy file for file (59 files); the whole suite on the workspace 264/264; the drivers' self-check and the check of the icons pass.
- **The switch**: no connection on either entrance before stopping (asked of the table of sockets: none); the rehearsal `--read-only` read and compared the two commands that start the containers anew; 23:27:22 the two containers of 066 stopped, 23:27:24 the two of 067 answer (`shanhe-online-dev-067`, `shanhe-online-fresh-067`; the data directories unchanged). Read back 32 lines: the ten files each entrance serves are the export byte for byte (20 `same`), the three historical previews 200, 401/401 without a bearer, the public session probe (run number 546, the main preview alone) 503 — the main library is full, no identity was made. The second entrance was not probed for a session.
- **After the switch** (23:27:43–23:39:23, on the main preview 43146; the drivers of the tree, the export 067's):
  - 547, the smoke of the shell: 11 checks.
  - 548, the online driver, `--full --identity-storage-fault`, 360×640 with touch: 139 checks, 31 screens, no text shrunk (the smallest 19); two screens were taken twice (`battle-help-3` and `map-targets-verified`: the labels changed across the picture, as the clocks go). The checks are those of 544, one for one. The texts of 31 screens: 12 are those of 544; the other 19 differ in the room's code, the clock, the stock, the score and the lines of seconds — and two of them (the two screens of the archive) in the label of the value and in the index line, which carry their separators now.
  - 549, the game driver through all 42 sites, 390×844: 153 checks, 83 screens, no screen taken twice, no text shrunk (the smallest 19). The texts of 83 screens: 81 are those of 545; the two that differ are `saved-expedition` and `overbudget-expedition`, in the label of the value alone (“军力价值 360 / 4,000”, “军力价值 1,160 / 4,000”).
- **Read on the receipts** (`logs/amounts-before-and-after.txt`, tool `scratch/amounts.py`; the texts screen by screen in `logs/campaign-texts-against-066.txt` and `logs/online-texts-against-066.txt`, tool `compare-receipts.py`):

  | where | before (066) | now (067) |
  |---|---|---|
  | online 544/548, the two screens of the archive | 载重 705 / 800 · 军力价值 2429 / 4000 (27) · 基础战力 1632 (19) | 载重 705 / 800 · 军力价值 2,429 / 4,000 (27) · 基础战力 1,632 (19) |
  | campaign 545/549, saved-expedition | 载重 110 / 800 · 军力价值 360 / 4000 (27) · 基础战力 235 (19) | 载重 110 / 800 · 军力价值 360 / 4,000 (27) · 基础战力 235 (19) |
  | campaign 545/549, overbudget-expedition | 载重 910 / 800 · 军力价值 1160 / 4000 (27) · 运输重量910超过上限800。 (24) | 载重 910 / 800 · 军力价值 1,160 / 4,000 (27) · 运输重量910超过上限800。 (24) |

  Of these lines, 6 held an amount of four or more digits in a row on the 066 build; none does on 067. Every line is drawn at the size it was (the labels at 27 in their box of 40, the index line at 19, the verdict at 24).
- **Seen with a player's eye** (`review/`, four pairs, the same crop before and after): the banner of the online archive at 360 wide (four times), the banner of the loadout that can be saved and of the loadout over its budget at 390 wide (three times), and its line of reasons (three times). The commas stand where the digits are closest together; nothing moved, the bar is as high as it was, the labels begin where they did.
- **The time**: from the making of the working folder (23:11) to the end of the runs (23:39) 28 minutes; before it a quarter of an hour (22:54–23:10) measuring the candidates on the pictures and the receipts of the 066 build.
- **Left**: the amounts of the battlefield — “储量 1200” in the line of a place's detail and “战场库存：粮194 …” glued to its words — are written as they were: they are in the page of the battle, which the online driver reads line by line; a candidate for a version of its own. The days and the seeds of the scenes stay plain, on purpose; “拥有 11400” as 058 left it.
