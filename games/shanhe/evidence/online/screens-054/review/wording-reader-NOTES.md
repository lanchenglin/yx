# Wording candidates F6, F7, F8, F11, F12, F13 — working notes (verification agent)

Written as I go. Final message is the report. All paths absolute.

## Sources read
- Page: /tmp/shanhe-space-054/stage/game/assets/ShanheGame.ts (1357 lines)
- Pictures: /home/lan/projects/yx-shanhe-pvp/games/shanhe/evidence/online/players-eye-052/desktop-*.png (1280x900, strip x=432..847, scale 416/780)
- Receipt: .../players-eye-052/desktop-receipt-391.json (`text[i]` = {screen, labels, smallest, shrunk, texts:[[text,fontSize],...]})
- Readback: /home/lan/projects/yx-shanhe-pvp/games/shanhe/evidence/online/room-input-053/wrap-reading-noto.json (`detail[i]` = {text, where, box, drawn, estimatedDrawn, estimated, real, met, given?})
  - `real` = lines as the engine drew them on the 053 build (read by wrap-readback.py on the page); `estimated` = text-fit.mjs's estimate.

## Findings

### Tools (mine, in this folder)
- `ink.py PICTURE x y w h --design D` : ink bands (text lines) inside a px box, with design units (D = desktop 1280x900: x0=432, s=416/780). `--design x0,scale` for others.
- `crop.py PICTURE x y w h OUT scale` : enlarged crop. `q.py substr…` : readback entries. `est.mjs 'text' size w h` : estimator (staged test/text-fit.mjs via plain node v22.19.0 at /tmp/yx-devtools.H7Uday4G/node-unpacked/node — not on PATH).
- `boxes.mjs substr…` : harness text boxes. `rem.mjs` : every NetworkError-layer text box of the harness screens (31 sentences).
- Engine source read (read-only): /mnt/c/ProgramData/cocos/editors/Creator/3.8.8/resources/resources/3d/engine/cocos/2d/utils/text-utils.ts fragmentText (WORD_REG: run of letters/digits = one token, else one char; SYMBOL_REG = never at line start; English word never split) and assembler/label/text-processing.ts (lines drawn with canvas textAlign; a line's width = advance width incl. trailing punctuation).

### Readback facts (wrap-reading-noto.json, 053 build): linesDiffer 0, drawnDiffer 0 -> estimator == engine for all 1235 texts. `met` is set only for storage/battle/policy/home-note texts (false elsewhere means "not flagged", not "unreachable").

### F6 (number off its measure) — measured 052 desktop pictures
- battle-help-1 壹 body: box design x80..700 (620 wide), 38 written, drawn 39, line height 54. Ink lines: x 82.5..667.5 / 80.6..684.4 / 80.6..523.1 (design); line 2 "择兵员和补给并保存。创建或加入6" leaves 15.6 of 620 -> "位" (39) does not fit. Estimator = readback `real` = picture.
- identity-write-rejected = session-capacity-rejected (same ink): box x58..722 (664), 26 written, drawn 27; line 1 ink 58.1..705.0 -> 17 spare, "点，" needs 54.
- Engine: fragmentText tokens = run of letters/digits | one char; a closing mark never starts a line (the char before it is carried down). No glue possible (ZWJ etc. are their own tokens).
- No test/driver matches either sentence (grep test/ server/: only '点击输入6位房间码', '6位英文字母房间码', a victory-report sentence).
- Drivers' wrapped-text rule (window-smoke.py wrapped_faults, online-smoke.py alike; pages.test.mjs faultsOf): `alone` (last line < 2 words or < 2 em), `split` (amount broken at , or . ; or measure word 缺/库存/可采/战力/损失/上限/现有 at line end + digits next), `marks`. F6 direction (amount at line END, measure on next line) is not covered -> passes today.

### F7 — measured
- archive-save-unknown, archive-summary-reminder: retry fill (167,73,57) = C.red #a74838; design x 508..756, y 1292..1412 (source 1226/1280 'danger').
- home x4 (uncertain-action-*, pending-cleanup-*): fill (50,96,77) = C.green; design x 557..739, y 1320..1440 (source 497 'primary'). battlefield-reminder and the modal (pending-quantity-blocked, recruitment-unknown-panel): green (488/497 'primary').
- All five call this.retryServer() (L340-349): hasPending -> network.retry() re-sends the stored pending command (same actionId; NetworkClient.ts 208-233) and shows the server's message; else poll(). Same meaning everywhere.
- History: 033 patch (evidence/online/campaign-touch-033/patch.py.txt lines 74-83) wrote the two archive lines with 'danger' from the start; band line 'primary'. ONLINE-ACCEPTANCE.md:268 records "档案页第二个操作位变为红色“重试/同步”" as a fact, no reason. The buttons it replaces are both 'secondary'.
- No node test or driver reads a button's style/colour (grep danger/primary/fill in test/: none for buttons).

### F11 — measured + simulated (remind.mjs -> remind.out)
- pending-quantity-blocked modal: text box design x84..490 (406), 25 written, drawn 26, line height 35; ink line 1 x 84.4..472.5, line 2 84.4..170.6. Receipt for this screen reads '…请重试原指令确认。' while the picture shows '…请先重试同一指令。': the page's poll (ShanheGame.ts:200) overwrites netError within a second.
- uncertain-action-after-503 home band: box x36..544 (508); ink line 1 37.5..528.75, line 2 37.5..253.1.
- Simulation of all 34 reminder sentences in the three boxes (modal 406x112, band 508x112, archive 708x60): TODAY the modal box leaves one char + mark alone for '连接中断，正在重连；共享战场继续。' ("…共享战场继"/"续。"), '待确认指令记录过大，原记录已保留。' ("…已保"/"留。"), '无法取得服务器战役，请稍后重连。' ("…重"/"连。"), '服务器拒绝指令，请重新同步身份。' ("…身"/"份。"); the archive box for '无法安全恢复待确认指令；原记录未覆盖，请保留本标签并检查浏览器存储。' ("…浏览器存"/"储。"). These break the project's own rule but no harness screen has the reminder in those boxes (harness: "network reminder N" = tab network, no room, no modal).
- atMarks(reminderText, 26, 406) / (…, 26, 508) / archive (…, 22, 708): fixes all of these and the reviewer's three; no new fault in Noto, Noto±5% Latin, Arial. atMarks with the WRITTEN size (25) would cut '已恢复待确认指令，' whose second half (16 chars = 416) does not fit 406 at 26 -> recut. So pass the drawn size.

### Scratch copy for running the node tests on candidate patches (my folder only)
- `scratch/base` = copy of stage/game. Baseline `node --no-warnings --test test/pages.test.mjs test/archives.test.mjs` (plain node v22.19.0): 13 s, exit 0 -> scratch/base-pages-archives.tap.

### F8 — measured (archive-supplies-large-targets, archive-save-unknown, ended-loadout-editable: same ink)
- header numbers "6,500" ink design x 50.6..131.2 (card 0), "933" 213.8..268.1, "6,500", "3,704" 500.6..581.2, "6,500" (31 bold, short()/f()).
- grid caption "拥有 6500" ink x 37.5..123.8 (w 86.2), y 866..883 (20) — box x+12, w 104, h 28 (L1255, plain `${owned}`).
- banner "载重 705 / 800" ink x 45.0..221.2; "军力价值 2429 / 4000" x 391.9..652.5 (26 bold, plain, L1235/1236); index line x 43.1..410.6 (19): "第 1 / 1 份 · 第163日统一 · 基础战力 1632" (plain).
- Formatted with f()/short(): L418 costs, L518 header amounts, L519 daily rate, L700 pacify cost, L704 forecast, L762 power, L796 capacity, L945 report strengths, L1215 summary resources, L1254 loadout amount, L1294/1295 ledger, L1301 ledger totals.
- Plain `${n}` where 4+ digits happen: L1255 owned, L1235 weight/limit, L1236 value/limit, L1241 power, L1219 army counts, L1063 battle stock, L946 losses, L741 site power, L1034 stock; Archives.ts L212-213 reasons (`运输重量${weight}超过上限${weightLimit}。`, shown in the verdict line L1267).
- Tests: pages.test.mjs:1861 pins the index line text `… 基础战力 5497\n上限为调试参数，非正式匹配标准` (and 1849 asItWas = history, must not change); archives.test.mjs:618 prefix '拥有 ' only; driver-check.py:175 INDEX sample '基础战力 5497' (tool self-check fixture). No driver matches '拥有 6500'.
- Caption box is 104 wide: "拥有 6,500" = 94.8 fits; "拥有 11,600" (capacity 1200+hall*200+warehouse*1500, max 11,600) = 105.6 > 104 -> would shrink to 19 (drivers fail a shrunk label). Plain 5 digits fit (100).

### F12 — measured
- supplies note (3 archive pictures): box (412,1032,332,100) 22 written, drawn 23; lines "每点一次 ±50。" 152 / "所有携带的物资都计入载重与军" 319 (box 332) / "力价值。" 75.
- troops note (704x108, 23): "每点一次 ±5 名。兵员合计决定载重与军力价值；至少携带 1 名兵，" / "粮食不少于兵数的一半。" / "带不走的兵员与物资仍留在原档，不会损失。" — fine.
- archive-empty card (60,695,660,126) 25 -> 26: "本次进度 0/42" / "拿下最后一个据点后，自动保存本次资源、军队、建筑和" (650) / "政策。" (78).
- identity card P2: "…当前为本机演示身" / "份，不是公开账号服务。"; network page netError line (48,1200,684,110) 24 -> 25: "…请检查浏览器存" / "储后重新连接。"
- room lobby (40,1246,700,70) 24: "…完成后可再" = 696 of 700 / "次约战。" 96.
- battle help: estimator = pixels for all six tips (see above).
- No test/driver contains these sentences (grep). browser-smoke mark_faults reads only AT_MARKS texts (battle reports, policy/battle entries, the index line).

### F13 — measured (f13.py): ink centre of each notice line against the sheet centre
- dense-sideways (2532x1170, dpr 3, scale 0.6923): title +2.5 px (+3.6 design); body -11..-13 px (-15.9..-18.8 design); button 0.
- sideways (844x390, scale 0.2308): title +0.5 px; body -4..-4.5 px (-17.3..-19.5 design); button 0.
- split-screen (390x422, 0.2487): title +0.5 px; body -4..-4.5 px (-16.1..-18.1); button 0.
- short-window (1280x450, 0.2667): title +0.5; body -4..-5 px (-15..-18.8); button 0.
- Cause: all five boxes are x=40, w=700 (centre 390), no indent; the engine centres a line by its advance width; each body line ends with a full-width mark whose ink fills the left ~0.3 em of its em box (measured on the dense picture: the "。" cell 572..637 design, ink 575..594) -> ink centre left by half the blank (0.3 em = 16-19 design). Title and button end with an ideograph -> centred.
- Receipt (main-window-receipt-387): sizes 133 / 61 / 60 / 57 / 61. pages.test.mjs 784-800 asserts values, sizes >= 12 CSS px sideways, not shrunk, button size; nothing on x.

### Correction to the brief
- 360x640 pictures: the sheet is height-bound: scale 640/1688 = 0.3791, sheet 296 px wide at x=32..327 (measured deep header columns in touch-battle-help-1.png and 385-360-main-army.png); not 360/780.

### Candidate patches run on scratch copies (patch-scratch.py; node --test on pages, archives, battle, rules = 144; with network-client, storage, archive-storage = 217)
- A (F11 atMarks x3 + F6c atMarks on unit notes): 144/144. B2 (F6a, F6b, F12 note/empty/lobby literal breaks): 144/144. C (F7 primary): 144/144. D (F8 caption f): 144/144. F (F13 shift): 144/144.
- B with F12netline (atMarks inside networkPage, L965): FAIL battle.test.mjs test 22 'room action and input targets…' — 'this.atMarks is not a function' (that fixture's ctx has no atMarks).
- E (F8 full: caption + banner + value + power + Archives.ts reasons): FAIL pages.test.mjs 108 (verdict lines pin `运输重量1388超过上限800。` etc., L1829-1835) and 109 (index line pins `基础战力 5497`, L1861).
- ALL (A + B2 + C + D + F together): 217/217, wrap-readback.mjs and text-fit.mjs run, text-fit report unchanged (0 shrunk).
- Harness records neither a button's style nor a rectangle's fill (screen-harness.mjs 277, 290-293) -> F7 can only be proven by pixels unless the recorder is extended.
- wrap-readback.mjs takes the reminder sentences only in the 508 band; no harness screen has the reminder in the 406 modal box or the 708 archive box.
