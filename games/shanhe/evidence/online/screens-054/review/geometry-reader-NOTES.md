# Geometry verification of F3 F4 F5 F9 F10 F14 F15 F16 F17 (054)

Working notes. Scripts and crops live here. Sources read: `/tmp/shanhe-space-054/stage/game/assets/ShanheGame.ts` (1357 lines).
Pictures: `/home/lan/projects/yx-shanhe-pvp/games/shanhe/evidence/online/players-eye-052/`.

Conversions: desktop px = 432 + d*416/780 (y = d*416/780, s=0.53333); touch px = d*360/780 (s=0.46154).

## Source map (from the first read)
- header 502-521; resource cards 513-520: rect(x,176,140,100), icon (x+17,195), name x+40,187 size 21, number x+12,217 size 31 h40, rate x+5,255 size 20 h26
- toast 470-479: rect(32,y,716,68|96), y = 1218 archive / 1374 network+battle / 1320; text 48,y+6,23,684,center
- network error 483-498; footer 822-844 (buttons at y=1442, x 24..756)
- battleMap 1118-1153: banner rect(24,412,732,120); panel rect(24,532,732,502); rows y=567/691/815/939 pitch 124; circle r24 (28 selected, stroke 3);
  pill rect(x-58,y+31,116,32); marker text(x-66,y+66,22,...,132,center,30,bold) -> line height 30; lines width 4 '#b5b59d' drawn first (1135)
- squad buttons 1026-1030 at y=1040 h120; target text 1164 h84; order buttons `orders` 1254 (1198 when trouble) h120; event line 1374 h48
- ended card rect(24,1044,732,310): title 1058 h52, reason 1116 h72, button 1196 h120
- archives: nav buttons 414..534; banner rect(24,542,732,96); titles y=548 h40 size 26; two-line text y=588 h48 size 19; buttons 646; grid 774..; note 1022; verdict 1156; actions 1292
- empty archive card rect(24,418,732,450); identity card rect(24,414,732,580) button 1060; room card rect(24,414,732,500) buttons 948/1090
- lineHeight(size,h): natural=ceil(size*1.4); lines=max(1,round(h/natural)); while lines>1 && h/lines<size*1.15 lines--; return min(natural, floor(h/lines))

## Findings
(see below as they are measured)

### Correction to the brief (measured, strip-bounds in px.py `geo`)
Both picture kinds are fitted BY HEIGHT (SHOW_ALL on 780x1688), not by width.
- desktop 1280x900: scale 900/1688 = 0.533175, strip x = 432.06..847.94 (the brief's 0.5333 is right within 0.03%).
- touch 360x640: scale 640/1688 = 0.379147, strip x = 32.13..327.87 (296 px), NOT 360/780: the sheet is 296 wide with 32 px margins.
  By width it would be 779 px tall; the pictures show the whole page incl. the footer. Measured: every touch picture has outside colour at x<32 and x>327.
- one touch picture is 640x360 (touch-window-notice-during-match) and one desktop is 1280x450 (window-notice-during-match).

### Measured (design units; px desktop / px touch)
- F4 card rect(x,176,140,100). Ink: label 193-214, number 225-248, rate 257-277.6; card bottom edge 276.16 px-edge. Desktop ink rows 137/138-147 where row 147 is only 17% card:
  ink falls PAST the card's bottom edge on all five cards (row 147 differs from bg on all 5); touch: ink rows 98-105, card edge at 104.64 -> row 105 entirely below the card (all 5 cards).
  Paddings: 17 above / -1.6 below (ink). Gaps label-number 13, number-rate 10.5. Reviewer's numbers hold (and it is 1.5 units worse: the ink overflows the card).
- F5 banner rect(24,542,732,96): title ink 555.2-583.3, line1 590.8-609.6, line2 615.2-633.9(+1 px) -> 13.2 above, 2.2-4.1 below. Touch: 11.9 above, 2.4 below. Holds.
- F3 panel rect(24,532,732,502) = rows 284..550 (edge 551.30 px). Marker ink on iron-b: rows 538-549 -> 1.3 px below (2.4 u), 3.7 px above the pill (6.9 u). Touch rows 382/383-391, panel last row 391: 0 px below.
  Other rows: marker ink y+70.5..y+91.5; pill bottom y+63 (7.5 above); next circle top y+100 (8.5 below) -- by design "midway" (pages.test.mjs:385-389 says so).
  Top circle first ink row 289 = 10.0 u below the top edge in all 16 desktop battle pictures. Pills end 32.5 u above the bottom edge in the 13 pictures without a bottom-row marker.
  Side gaps: pills 46.8..732.3 -> 22.8 u (12.2 px). All of F15's numbers hold.
  Marker text box is y+66..y+96: for the bottom row 1005..1035 -> the box itself pokes 1 unit out of the panel (ink clears by ~3.5).
  Slack: panel 502 = top 11 + (543..1035 = 492) - 1. A selected top-row node has a ring r28 + stroke 3 -> top at y-29.5 = 537.5 (5.5 u from the edge). So rows can move up at most ~3 before the ring touches the panel's top.
- F9 roads: vertical roads food-home, home-iron, pass-camp, camp-ford (x=105 and x=247, both sides) pass behind the marker of the UPPER node (food, home, pass, camp). Lines drawn first (1135), 4 wide '#b5b59d'; the pill is opaque paper; the marker has no backing.
  Desktop: centre column of home-a: road-coloured rows 469-475 and 480-487 with glyph ink 476-479 between -> the road shows above, between and below the glyphs. Touch the same (rows 334-337, 338-340 ink, 341-344 road).
- F10 bar: deep rows 733-767 (edge 732.6..768.8 px = 1374..1442), cols 449..846 (32..748). Order buttons' last row 732 (retreat-food-tick, three-squads-one-place); footer green first row 768. 0 px both sides.
  Ended state: card ends at row 722 -> 10 px above, 0 below. Archive: bar 650..684, actions from 688 -> 3 px (6 u) below; home: bar 703..740, footer 768 -> 27 px (54 u).
  Toast lasts 3.5 s (notice(), line 290) after every order reply with notify (line 335).
- F14 banner full rows 220-282, panel 284-550, row 283 is the shared boundary (65% deep + 35% panel): 0 gap at x=390 and x=40; at the sides the two r14 corners leave a bg notch ~8 u wide (cols 443-448 = d20.5..31.7) and 2-6 px tall.
  Panel -> squad buttons: rows 551 (30% panel), 552, 553 bg, 554 (50% green) = 6 u (3.2 px). Ended: card at 1044 -> 10 u.
- F16 header 0..158. Logo 30..88 x 32..104. Title ink x110.5..270, y39.4..78.8; sub1 91.9..112.5; sub2 125.7..148.2 -> 39.4 above, 9.8 below. Right block ink 45.0..110.7 (centred, 45/47.3), right edge 735.1 -> 44.9 u from the page edge (23.9 px) vs logo 30 u (16 px). Holds.
- F17 result card 1044.7..1354.2: title ink 1065.3 (20.6 above), button 1196.6..1314.8, 39.4 below. Identity card 414.5..994: castle top 470.8 (56 above), body ink to 890.9 (103 below), green button 1061.6 (67.6 below the card).
  Room card 414.5..913.4: first ink 453.9 (39.4), last ink 840.2 (73.2 below), button 949 (35.6 below the card). Empty archive 418.2..868.4: castle 485.8 (67.6), body to 802.7 (65.7), button 1131 (262.6 below). All the reviewer's numbers hold.

### Tests that pin these numbers (stage/game/test)
- pages.test.mjs:351 notice of a battle room pinned to [32, 1374, 716, 68]; :349 assertFeedback: must not overlap a control, within [1218,1442].
- pages.test.mjs:1861 index line pinned to [42, 588, 700, 48, 19, 24]; :1868 the two labels pinned to [548, 40] x2; :1870 labels must not overlap the line.
- pages.test.mjs:385-389 marker hangs 94 below the top of the place (y+66 with the place at y-28) -- "midway between the plate and the next row" is deliberate.
- nothing pins the resource-card text positions (187/217/255/195), the header's right box (515) or the map rows.
- Baseline on an untouched copy (trial/base): node --test pages.test.mjs battle.test.mjs -> 88 pass, 12.6 s (node = /tmp/yx-devtools.H7Uday4G/node-unpacked/node v22.19.0, used read-only).

### Trial patches on copies (trial/patch.py, trial/base untouched, trial/all = F4+F5+F10+F16; node tests run read-only)
- f4 (resource card: icon 195->187, label 187->179, number 217->209, rate 255->247, i.e. all -8): 88/88, no test change.
- f5 (banner: the two labels 548->544, index line 588->584): 87/88; only pages.test.mjs:1860 (pinned y 588) and, after that, :1868 (pinned [548,40] x2) -> with both updated 88/88.
- f10 (notice on a battlefield: bar 60 at y+4 = 1378, text at +2): 87/88; only pages.test.mjs:351 (pinned [32,1374,716,68]) -> updated 88/88.
- f9 (backing 132x32 at y+65 behind the marker), f16 (header right box 515->530), f3 (rows -3): 88/88 each, no test change.
- all (f4 -8 + f5 -4 + f10 + f16) with the three expectations updated: 88/88.
- online-smoke.py:815 assumes the archive Notice is 716x68 (archive views only; untouched by the battle-only change). No driver names 1374/588/255/515.

### Final numbers worth quoting
- F3 iron-b marker ink desktop px(783-800, 538-548) = the reviewer's box exactly; 3.8 px to the pill's bottom edge, 2.3 px to the panel's bottom edge (551.30). Touch: 3.1 / 1.0 px.
  A middle-row marker (home-a): 3.9 px under its pill, 4.9 px over the next circle (touch 3.1 / 2.9). So the bottom row loses 2.6 px (desktop) / 1.9 px (touch) against a middle row.
- Event line under the map (no toast): ink d1385-1410 (rows 738/739-751/752) -> a bar at 1378 still covers it by 7 units.
- Room screen: bar 1320..1388, footer at 1442 -> 54 units (28.8 px); the hint's last ink row ends at d1294 (26 units above the bar).
- Page band 412..1442 = 1030 = 120 (banner) + 502 (map) + 6 + 120 (squads) + 4 + 84 (target text) + 6 + 120 (orders) + 68 (notice): no slack anywhere.
