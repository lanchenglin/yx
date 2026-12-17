# The report of the review agent of the phone-size pictures (run 363) and of the window driver's seven — as it came back, 2026-12-05 23:59

Written here by the main session from the agent's final message, so that it is kept with its crops. Each finding was then looked at by the main session in a crop, in the pixels and in the source; what came of each is in NOTES.md ("Progress 2026-12-06 00:22").

**1. Coverage.** 72 pictures opened, none failed: all 65 `touch-*.png` (64 at 360x640; the only landscape one is `touch-window-notice-during-match.png` at 640x360; four pairs are byte-identical) and all 7 `344-*.png`. Each was viewed at 2x, with suspicious areas re-cropped at 4x–12x. Text was cross-checked against `touch-receipt-363.json` (text only). All crops are under `agent-touch/`.

**2. Findings (most certain first)**

**A. `touch-battle-result-b.png` — the "已认输。" band hangs out of the result card.** certain
- Region (41, 494, 278, 34). The dark band spans x 44–315, y 501–526; the cream result card ends at y≈513.
- The band's bottom 13 px sit on the page background and cover the card's bottom edge and corners. It is also only 2 px under the button "返回大厅 · 再次约战” (ends y 499).
- In `touch-battle-result-a.png` the same card ends at y 513 with the button inside and 14 px of card below it.
- The text “已认输。” itself is complete (9 ink rows inside the band).
- Crops: `crop-touch-battle-result-b-result-x4.png`, `crop-battle-result-a-vs-b-bottom-x5.png` (side by side), `crop-battle-result-b-bottom-left-corner-x10-nn.jpg`

**B. `touch-battlefield-reminder.png` — squad info loses a line when the retry notice appears.** certain
- Region (44, 438, 200, 36), under the chips "A1 · 45兵 在西前营” / "A2 · 5兵 在西前营”.
- Only “目标：西前营 · 战略据点” remains, at about 12px instead of the usual 15px, 3 px above the button row (starts y 455).
- “补给畅通 · 只能选择相邻地点” is gone, although every other battlefield screen shows it (e.g. `touch-connected-capture-supplied.png`, lines at y 444–453 and 460–469). The receipt for this screen lists only the one line.
- The line is not cut mid-glyph; the glyphs are complete but smaller.
- Crops: `crop-reminder-vs-connected-lower-x4.png` (side by side), `crop-touch-battlefield-reminder-lower-x4.png`

**C. Village map: red "!" markers are drawn on top of the name labels.** certain
- On “农田 1" / “农田 4" the marker covers the lower-left of “农”; on “兵营 1" it covers the bottom of “营” and pokes 1 px below the label. The third marker, beside “攻城工坊”, stands free and is whole.
- At 360x640, in all 8 home-screen pictures:
  - "农田" label x 117–164, y 217–227; marker x 129–130, y 223–226.
  - “兵营 1" x 178–226, y 267–276; marker x 200–201, y 274–277.
  - Region (112, 212, 122, 70).
  - Files: `touch-given-back-second-tab.png`, `touch-shared-when-full-second-tab.png`, `touch-pending-cleanup-rejected.png`, `touch-pending-cleanup-restored.png`, `touch-uncertain-action-after-503.png`, `touch-uncertain-action-recovered.png`, `touch-uncertain-action-restored.png`, `touch-player-0-connected.png`, `touch-player-1-connected.png`.
- `344-portrait.png`: region (105, 282, 160, 90); “农田 1" x 111–175, y 286–300 with marker x 128–130, y 294–299; “兵营 1" x 192–256, y 351–365.
- `344-small-phone.png`: region (100, 190, 105, 60).
- Crops: `crop-touch-given-back-second-tab-farm-alert-x10.png`, `crop-touch-given-back-second-tab-barracks-alert-x10.png`, `crop-touch-player-0-connected-farm-alert-x10.png`, `crop-touch-player-0-connected-barracks-alert-x10.png`, `crop-344-portrait-farm-alert-x10.png`, `crop-344-portrait-barracks-alert-x10.png`, `crop-344-small-phone-markers-x6.png`

**D. Village map: the granary's flag pole runs down through its name label.** certain at pixel level, subtle
- Day-1 village, 360x640 (the seven home pictures other than player-0/1): the pole at x 276 crosses the label “粮仓 ＋" (y 316–326) and passes through the "＋" (glyph x 271–277). Region (240, 298, 62, 36).
- `touch-player-0-connected.png` / `-1-`: the pole runs 1 px to the right of the "3" in “粮仓 3" (pill x 239–287, y 316–325). Region (236, 286, 66, 48).
- `344-portrait.png`: pole at x 323, 2 px right of the "＋", still through the label (y 416–430). Region (262, 396, 72, 42).
- Crops: `crop-touch-given-back-second-tab-granary-plus-nn-x12.png`, `crop-touch-given-back-second-tab-granary-lanczos-x8.png`, `crop-touch-player-0-connected-granary-lanczos-x8.png`, `crop-344-portrait-granary-x8.png`

**E. `touch-room-input-empty.png` / `touch-room-input-filled.png` — room-code text sits at the top of its box.** probable
- Region (42, 322, 276, 46). The box is y 323–367.
- The placeholder “点击输入6位房间码” (ink y 327–335) and the typed "UOVCRU" (y 324–332) have about 4 px above and 30 px of empty box below. It looks top-aligned rather than centred.
- Crops: `crop-touch-room-input-filled-input-x6.png`, `crop-touch-room-input-empty-input-x6.png`

**F. Troop label under a bottom-row map place touches the panel edge.** probable, minor
- In `touch-natural-home-victory-a.png` (“敌5"), `touch-natural-home-victory-b.png` ("我5") and `touch-home-threat-map.png` ("我5"), under 东铁谷.
- Region (270, 378, 50, 14): ink rows 383–390, panel ends at y 391–392, so the margin is 1 px versus 4–5 px at the top of the map. Not clipped.
- Crops: `crop-home-threat-map-bottom-edge-x8.png`, `crop-touch-natural-home-victory-a-mapbottom-x5.png`

**G. A number is split from its unit at a line end.** certain (visible), minor; possibly the known “词被拆在两行” item
- `touch-identity-write-rejected.png` and `touch-session-capacity-rejected.png`, region (52, 270, 270, 28): “…必须在服务器记录下完成42" / “点，再用自己的远征档案参战。"
- `touch-battle-help-1.png`, region (60, 224, 232, 48): "…创建或加入6" / “位码房间，双方准备开战。"
- Crops: `crop-touch-identity-write-rejected-card-x3.png`, `crop-touch-session-capacity-rejected-card-x3.png`, `crop-touch-battle-help-1-para1-x4.png`

No group was free of findings: the two-player set has A, B, E, F, G, and the `344-*.png` set has C and D (in `344-portrait.png` and `344-small-phone.png` only). The five “画面太小” notice pictures are clean.

**3. Checked and found fine**

- Archive dark band: line 3 “上限为调试参数，非正式匹配标准” is complete (7 ink rows, same as line 2), not clipped.
- Troops tab: “骑兵 ＋5" is correctly greyed at 拥有 0; “石料／铁锭 −50" greyed at 0 carried.
- Battle maps: 15 node labels legible, connector lines do not cross labels; “我45", “我30/敌19", “我44"/“敌44" do not touch neighbouring icons.
- `touch-opponent-away-map.png` (3:49, “A2 · 38兵”) versus `touch-opponent-away-orders.png` (3:50, 3+9+18 = 30): different minutes, consistent with the receipt.
- Red status bars “本营城防 0 · 本营已失守” and “本营城防 100 · 已见近营敌军” fit inside the band.
- `touch-invalid-orders-explained.png`: “请选择本营或前营” is consistent, because the squad's target is 山河中城.
- `touch-uncertain-action-recovered.png`: “已推进一日” with the header still at “开元 3 日” and unchanged totals, same as the pre-retry screen; I did not judge it a defect.
- Help pages 1/3–3/3: 上一页/下一页 disabled states are correct, text fits.
- Locked-loadout screens: the small cream diamonds between adjacent grey buttons are just rounded corners.
- Farm card text is “每级提高每日收粮24" (每, not 与).
- `344-sideways-after-going-on.png` (180 px column) and `344-small-phone.png`: nothing clipped at the bottom; nav labels have 3–5 px spare.
- `344-dense-sideways-opened.png`, `344-sideways-notice.png`, `344-split-screen-notice.png`, `344-short-window-notice.png`, `touch-window-notice-during-match.png`: notice centred, whole.
- Noted, not reported as defects:
  - “四十二城已统一” and “四十二地已统一” appear on the same card in `touch-player-0-connected.png`.
  - The header shows "6,500" where the loadout grid shows “拥有 6500".
  - The granary alone carries two green flags in the day-163 village.

# The review agent of the desktop-size pictures (run 364) — no report: it was cut off twice by a 502 of the gateway

It had opened all 65 `desktop-*.png` and was into the 390-wide local pictures (336 Read calls, 113 crops under `/tmp/shanhe-space-051/scratch/look/review/agent-desktop/`). Its working notes were read back from its transcript with `scratch/look/transcript-texts.py` and `transcript-doubts.py` (text and reasoning blocks only, bounded). Its candidates, each checked by the main session in a crop and in the source:

1. **Real:** the village's villagers are drawn after the names of the buildings, and two of the three stood on them — a red body and a tan head over “农田 N” and over “兵营 N”.
2. Looked at, left: the third line of the expedition editor's dark band has 2 design units under it and 6 above the first line (`rect(24, 542, 732, 96)`, two lines of 24 in a box of 48 at y=588). The panel is pinned “as it was” by a test of 048; nothing is clipped.
3. Looked at, left: the notice during a battle (`y = 1374`, 68 high) sits between the order buttons and the footer with about 2 CSS pixels either side — painted as low as it can be, by design; nothing overlaps.
4. Looked at, left: the strength under a place of the map's bottom row (“敌5” under 东铁谷) has under 1 CSS pixel to the edge of the map panel; drawn whole, flush with the edge.
5. Looked at, left: “四十二城已统一” in the band against “四十二地已统一” in the record and “N地” on the rewind button — the game says 城, 地, 领地 and 据点 for the same forty-two places. Wording, not a visible fault.
