# 059 — working notes (the notice for a window too small: its body centred on its ink)

The light way from beginning to end, as 058 was. Times are of 2026-12-15.

## Before: candidates for 059

- 14:55 two readers that look at pictures only were set to go through the current build's screenshots (the campaign of 058, 35 pictures; the online run of 057, 68 small and 31 desktop), to find candidates for the versions after this one. They write into `/tmp/shanhe-space-058/review/`.
- The sentence near line 965 of the page (a candidate 054 left): 056's `connectNote()` already breaks it after marks or by its clauses (line 1067 now) — taken off the list.
- The other amounts of the expedition page (`scratch/f9-measure.mjs`, `logs/f9-measure.txt`, the tree's estimator, both fonts, Latin ±5%; the page's own rule for the line height): the two lines of the banner (26, box 345 × 40) and the index line (19, box 700 × 48) take the separator in every reading — the widest is “军力价值 12,500 / 4,000” at 286.1 of 345 and “… 第120日统一 · 基础战力 33,927” at 414.5 of 700; drawn 27 and 19 everywhere. It is more than a light version: the reasons of the verdict (“运输重量1388超过上限800。”), what pages.test.mjs pins (lines 1972–1978) and what the drivers read (driver-check.py `INDEX`, browser-smoke.py, online-smoke.py) would change with them. Left as a candidate; the first reading of the index line was 16 because the default line height (27) was used — the page's rule gives 24 for that box; measured again with `lineHeightOf`.
- F13 (the notice for a window too small): the window driver on the 058 build (`runs/window-516`, 15:03:11–15:03:34, 21 checks, 7 pictures), then `scratch/f13.py` on its four pictures of the notice (`logs/f13-before.txt`): the title is +1.9…+3.6 design units from the sheet's centre, the button 0, and the five lines of the body −15.0…−19.5 (the sideways phone 844×390: −17.3…−19.5; the split screen 390×422: −16.1…−18.1; the short window 1280×450: −15.0…−18.8; the dense one 2532×1170: −15.9…−18.8). At 60 that is 0.30 em, at 56 0.30 em too. So: three tenths of the size.

## The change

- 15:07:06 the working folder (`src/setup.sh`): the base is 058's development copy (59 files), the workspace is 058's file for file.
- 15:09:32 `src/apply.sh` — `src/dev-059.py`: `windowNotice()` — the three texts under the title move right by three tenths of their size (58, 58, 57 for 40); pages.test.mjs reads the four boxes (centred on the sheet, or on their ink where every line ends with a mark; inside the sheet).
- 15:09–15:11 `src/ask-pages.sh`: the development copy 48/48; the control (the page of 058 with the tests of 059) 47/48 — ““字会小到看不清。” is centred on its ink”, actual 0, expected 18; the page moved by six tenths 47/48 — actual 36.
- 15:11:48 `src/dev-tests.sh`: strict `tsc exit 0`, the driver self-check `driver-check exit 0`.
- `src/make-shifted-scripts.py` made build.sh and the two switch scripts (the occurrences of the two versions are counted: 21/11, 21/18, 9/0 — in 058 lines were counted for occurrences); land.sh was derived with four replacements (the suite's list keeps the tests of the archives).
- 15:11:56–15:13:01 one build, Creator 36, passed; 32 files, `./assets/main/index.js` alone differs from 058 (edbc215d… → 7d7659f7…).
- The rehearsal of the switch: the two containers of 058 are as they were made; the two commands are the two they must be.
- 15:14:38 landed: before, the 59 files of the base were 058's in the workspace; the development copy changed the two files; after, the workspace is the development copy; 249/249; driver-check and the icons pass.
- 15:14:44 no connection on either entrance (`ss`), 15:14:52 the two of 058 stopped, 15:14:54 the two of 059 answer.
- Read back 32 lines: 20 `same`, the three previews 200, 401/401, the one public session probe (run 517) 503 — the main library is full, no identity was made.
- 15:15:13–15:15:37 after the switch: the shell 518 (11 checks), the window driver 519 (21 checks, 7 pictures).
- `logs/f13-after.txt` (the same four pictures of 519): the five lines of the body −0.5…+0.5 px sideways, 0.0…+0.5 split, 0.0…+1.0 short (“电脑请把窗口拉大。” +3.8 design), 0.0…+1.5 dense (+2.2 design); the title and the button as before.

## Not done (the light way, as in 058)

- No mutation list; no trial build; the suite was run on the workspace at the landing only; after the switch only the shell and the window driver ran (the three other local drivers and the online runs did not: they never open a window too small for the sheet — the online driver does, in its “window too small during a match” step, which reads only that the notice is there).
- Other fonts: the three tenths were read on this machine's Noto Sans SC only. On a font whose marks sit elsewhere in their em the lines would be off by as much as the difference; before 059 they were off by the whole of it in every font.
- A centred text that ends with a mark anywhere else in the game (a notice, a dialog) is centred by its advance as before: lines of one text end differently there, so one shift would not fit them all.
- From the candidate first: the window driver during an online match (`window-notice-during-match`) was not run on this build.

## Mistakes of mine (kept)

- `make-shifted-scripts.py` first held the numbers of lines (17/10, 16/13, 6/0) for occurrences — the same slip as in 058 — and was corrected before it ran (21/11, 21/18, 9/0).
- The first deriving of land.sh stopped on an anchor counted wrong (five occurrences of the tests of the archives, one of them the suite's own list): four replacements by their context instead.
- The first reading of the index line gave 16 for its size: the estimator's default line height; measured again with the page's rule.
- `f13.py` calls most bands “button” (the lines are more than half the sheet wide); the rows tell which is which. Left as it is: it is a reading for this one question.
