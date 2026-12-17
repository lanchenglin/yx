# 052 的桌面尺寸截图：只看图的审读（为 054 的第一条候选准备）

审读 agent（general-purpose，只许写本目录）看的是 052 的 `desktop-*.png` 65 张与 `387-main-*.png` 7 张。
它交不了 `REPORT.md`（工具拒绝子代理写报告文件）；报告由主会话把它的最终消息译成中文、按原来的编号与坐标存成这份文件（2026-12-06 05:10）。
**这里每一条都只是 054 的候选**：没有在放大图、像素与源码里各核过一遍之前不算数；053 只修了输入框，所以 F2 在 053 的构建上应当已经不一样了（待看 053 的截图）。

所有坐标都是图片像素 (x, y, w, h)，从左上角量起。

## 1. 覆盖

- 用 Read 打开了 72 张图，没有一张失败：65 张 `desktop-*.png`（64 张 1280×900，1 张 1280×450）与 7 张 `387-main-*.png`。
- 其中 36 张放大成裁图重看（31 张桌面、5 张窗口驱动；69 个裁图文件）。其余按 1:1 看并用像素扫描核对。
- 64 张 1280×900 的图里条带都是 x=432..847（416 px），两边各 432 px 边距，单色 (23,43,42)，没有杂点。
- 六对名字不同的图像素相同：
  - archive-save-confirmed = archive-supplies-large-targets
  - battle-help = battle-help-2
  - player-0-connected = player-1-connected
  - shared-when-full-second-tab = given-back-second-tab
  - uncertain-action-restored = pending-cleanup-restored
  - desktop-window-notice-during-match = 387-main-short-window-notice

## 2. 发现（从最确定排起）

### 确定

**F1. 重试按钮画在提示卡片上面。**
- 图：battlefield-reminder、pending-cleanup-rejected、pending-cleanup-restored、uncertain-action-after-503、uncertain-action-restored。
- 框：提示卡片 (444,704,392,64)；按钮“重试/同步” (729,704,96,63)。
- 玩家看到的：白色提示条通到最右边，绿色按钮压在它右端上，上下与卡片边齐。按钮右边还露出 11 px 宽的一条卡片和它的圆角。
- 按钮右边（x=824）比下面那排按钮（x=834）短 10 px，右边上下两个绿按钮对不齐。
- 回执一致（“上一条指令结果未知，请重试原指令确认。”、“重试/同步”）。
- 裁图：`b16-bfr-bottom.png`、`b40-pcr-notice.png`、`b63-uaa-notice.png`。

**F2. 输完的房间码贴在输入框上沿。**
- 图：room-input-filled。框：输入框 (445,454,391,63)；“BJYELU” (612,456,57,12)。
- 玩家看到的：房间码离上沿 2 px，下面空着 49 px。room-input-empty 里占位字“点击输入6位房间码”是居中的（行 478..491），所以一有输入字就跳上去。
- 回执一致（“BJYELU | 32”）。
- 裁图：`b51-rif-mid.png`、`b50-rie-mid.png`。
- （主会话注：这就是 053 修的那一处。）

**F3. 底排据点上的兵力标记挤在地图面板的下沿。**
- 图：home-threat-map（“我5”）、natural-home-victory-a（“敌5”）、natural-home-victory-b（“我5”）。框：(783,538,18,11)。
- 玩家看到的：“东铁谷”药丸下面的标记下沿到 y=548，面板边在 y=549/550，药丸在 y=533——下面 2 px，上面 4 px。别的据点上的标记上下各有 5–6 px。
- 回执一致。
- 裁图：`b23-htm-wo5-nn.png`、`b33-nhva-map.png`。

**F4. 每张资源卡片的第三行贴着下沿，图标贴着左边。**
- 带页眉的 64 张桌面图都有；量了三张，全部都看到，387-main-portrait 上也有。
- 框：第一张卡 (443,94,74,54)；五张卡是 x=443..516、523..596、603..676、683..756、763..836。
- “+0/日”、“+5/日”或“战场库存”印在卡片的最后一行（墨迹到 y=147，卡片下沿 y=147），标签上面有 7 px。
- 图标离左边 3–6 px，而数字行与速率行是居中的（左右各 21–24 px）；标签右边空着 22–30 px。
- 回执一致。裁图：`a01-asc-rescard-nn.png`。

**F5. 档案配装横幅的第三行离下沿 2 px。**
- 图：archive-save-confirmed、archive-save-unknown、archive-supplies-large-targets、archive-troops-large-targets、ended-loadout-editable、playing-loadout-locked、prepared-loadout-locked、unready-loadout-editable。
- 框：横幅 (445,289,390,51)。“上限为调试参数，非正式匹配标准”到 y=337，横幅到 y=339；第一行离上沿 7 px。
- 战场画面的两行比分横幅上下是 12 与 10 px，看着是对的。
- 回执一致。裁图：`a01-asc-banner-nn.png`。

**F6. 数字与它的量词拆开。**
- battle-help-1，壹的正文 (475,300,330,80)：“创建或加入6” / “位码房间”。
- identity-write-rejected 与 session-capacity-rejected，卡片正文 (460,380,360,55)：“记录下完成42” / “点，再用自己的远征档案参战。”
- 回执一致（“创建或加入6位码房间”、“完成42点后”）。
- 裁图：`b10-bh1-text.png`、`b25-iwr-top.png`。

**F7. 同一个按钮“重试/同步”在档案里是红的，别处是绿的。** 是不是有意如此不由审读判断。
- 红：archive-save-unknown 与 archive-summary-reminder，按钮 (704,689,122,63)。
- 绿：主页的四张（压在卡片上，F1）与 battlefield-reminder。
- 裁图：`a02-asu-bottom.png`、`a04-asr-bottom.png` 对 `b40-pcr-notice.png`、`b16-bfr-bottom.png`。

**F8. 同一屏上千分位不一致**（小）。
- 档案配装画面：页眉写“6,500”与“3,704”；网格说明写“拥有 6500”与“拥有 3704”（452,462,48,10）；横幅写“军力价值 2429 / 4000”。
- 回执一致。裁图：`a01-asc-grid.png`。

### 很可能

**F9. 战场地图上连线从兵力标记中间穿过去。**
- 图（标记所在的据点下面还有据点）：battle-a-start、battle-b-start、battlefield-reminder、connected-capture-supplied、map-targets-verified、natural-home-victory-a、natural-home-victory-b、retreat-food-tick、supply-cutoff-attrition、three-squads-one-place、home-threat-map。
- 框（battle-a-start）：(476,473,24,10)。
- 粗体的“我45”/“我43”/“我44”/“敌45”没有底色；通到下面据点的细线从字中间露出来。名字药丸是不透明的。山河中城下面的标记是干净的。
- 回执一致。裁图：`a06-basa-wo45-nn.png`。

**F10. 深色状态条夹在两排按钮之间。**
- 图：battle-result-b（“已认输。”）、retreat-food-tick（“A1撤回西本营。”）、three-squads-one-place（“A1拆分出A3。”）。框：(449,733,382,35)。
- 状态条下沿是 y=767，“返回共享战场”从 y=769 开始，看着像按钮的盖子。它比那排按钮每边窄 4 px。
- retreat-food-tick 与 three-squads-one-place 里它离上面的灰色按钮排也只有 1 px；battle-result-b 里离结算卡片 10 px。
- 同一条状态条在档案画面里留 4 px，在 room-waiting 与主页画面里留 31 px。
- 回执一致。裁图：`b15-brb-bottom.png`、`b62-tso-bottom.png`。

**F11. 提示句折行时把一个词拆开。**
- pending-quantity-blocked，模态提示 (475,583,222,64)：“请先重试同” / “一指令。”
- recruitment-unknown-panel，同一个框：“请重试原指” / “令确认。”
- uncertain-action-after-503，主页提示 (444,704,392,64)：“已保留原” / “指令，请稍后重试。”——折行是被 F1 的按钮挤出来的；第一行末尾离按钮 12 px。
- 回执里是整句，一致。
- 裁图：`b42-pqb-notice.png`、`b48-rup-notice.png`、`b63-uaa-notice.png`。

**F12. 词被拆到两行、末行只剩一两个词**（小）。
- 配装物资说明，五张档案图，(652,482,182,126)：“载重与军” / “力价值。” 裁图 `a01-asc-note-nn.png`。
- online-empty-archive，(480,378,320,52)：“军队、建筑和” / “政策。”——连词收在行尾，一个双字词加句号单独成行。裁图 `b35-oea-top.png`。
- identity-write-rejected 与 session-capacity-rejected：“演示身” / “份，”与“浏览器存” / “储后重新连接。” 裁图 `b25-iwr-bottom.png`。
- room-input-empty 与 room-input-filled，(455,668,370,32)：“完成后可再” / “次约战。”
- battle-help-1/2/3：“到档案选” / “择兵员”、“并行” / “军。”、“可” / “分兵”、“补兵数” / “量”、“粮” / “铁”、“即获” / “胜。”、“相同则” / “平局。”

**F13. 窗口提示的正文各行没有排在标题的正下方居中**（小）。
- 图：387-main-sideways-notice（条带 (332,100,180,235)）、387-main-split-screen-notice、387-main-dense-sideways-opened、387-main-short-window-notice。
- 标题与按钮是居中的（0 到 +2.5 px）。五行正文在缩放 0.23–0.25 时偏左 4–4.5 px，缩放 0.69 时偏左 12.5 px，每个缩放下都约合 19 个设计单位。每行都以 。，；结尾。
- 回执（main-window-receipt-387）一致。
- 裁图：`w5-sideways-notice.png`、`w7-split-notice.png`、`w1-wn-strip.png`。

### 也许

**F14. 比分横幅与地图面板贴在一起。**
- 23 张战场画面图都有。框 (436,268,90,40)。
- 横幅的最后一行是 y=282，面板从 y=284 开始，中间没有一行背景；只有圆角在两边留出缺口。
- 面板到 y=550 结束，部队卡片在 y=554（2 px）。别处卡片之间是 6–11 px，同一条深色横幅在档案画面里留 7 px。
- 裁图：`a06-basa-junction-nn.png`、`a06-basa-junction2-nn.png`。

**F15. 地图的内容在面板里偏上。**
- 所有战场画面图。框 (445,284,390,267)。
- 顶上的圆圈离面板上沿 5 px；最后一排药丸到 y=533，面板到 y=550（17 px）；左右各空 12 px。
- 裁图：`a06-basa-map.png`。

**F16. 页眉左边的文字块偏低；右边的块比图标缩得更多。**
- 每个带页眉的画面。框 (432,0,416,84)。
- “山河起业”从 y=21 开始，第三行到 y=78，页眉到 y=83：上面 21 px，下面 5 px。
- 右边的块（行 24..59）是居中的。它右边到 x=823（离条带边 24 px）；图标的左边在 x=448（16 px）。
- 回执一致。裁图：`a01-asc-head.png`。

**F17. 同类卡片的内边距不一样**（设计层面）。
- 结算卡片，battle-result-a 与 -b，(445,557,390,165)：标题上 11 px，按钮下 20 px。
- 身份卡片，identity-write-rejected 与 session-capacity-rejected，(445,221,390,309)：上 30 px，下 55 px，到绿色按钮 36 px。房间画面留 19。
- 房间卡片：20/39。空档案卡片是匀的（36/35）。

### 乍看不对、其实不是

- “±50”/“±5”在这个字号下读成“土50”/“土5”；回执说的是 ±。裁图 `a01-asc-note-nn.png`。
- 提示标题是“画面太小”，不是“大”；平滑放大看着像“大”，像素裁图与回执都说“小”。裁图 `w1-wn-title-nn.png`。
- 部队详情模态里的“兵种/补兵”格子看着像只画了角：描边 1 px、只比卡片深 5 级左右。裁图 `b18-dsd-cells-nn.png`。
- single-rebuild-ready 里的灰色按钮按 1:1 看是“请选择部队队”；回执与放大图是“请选择部队”。裁图 `b59-srr-top.png`。

## 3. 看过、没问题的

- 边距：每张图里条带居中（432/432、994/994、331/332、97/97、28/28），单色，没有杂点；竖屏那张是满幅的。
- 底部导航：选中药丸的文字居中；六项间距 69 px，关于条带对称。
- 战场地图：比分横幅里的红色警示条居中（两边各缩 6 px），文字与上面一行对齐。名字药丸把线盖得很干净。
- 帮助对话框：文字放得下，左右各 20 px；翻页“上一页 1 / 3 下一页”是对称的；灰掉的翻页按钮每页都是灰的。
- 九个部队详情模态：没有重叠；灰色的原因按钮都在一行里。
- 房间画面：房间码块居中，按钮对齐。
- 第 163 日的村庄：屋顶旗子不压药丸；弓坊上红白圆形徽记只盖住河岸。
- “弓坊 +”在每个缩放下伸过河的左岸约 14 个设计单位；它不透明，没有盖住什么。
- 窗口提示：文字都读得出，提示后面看不到游戏，所以没有盖住什么。387-main-sideways-after-going-on 在缩放 0.231 下是完整的首页，版面完好；读不出的字是被提示过的那种情况。
- 小手机与竖屏：版面与桌面条带相同，除 F4 与 F16 之外没有别的。

## 4. 从图上判断不了的

- 输入框聚焦时的样子，悬停与按下的状态。
- 资源卡片最后一行是不是真的被切掉了（墨迹到了边；看不出有截断）。
- 真机渲染（像素比大于 1、字体微调），主页以外的画面在手机尺寸下的样子。
- 颜色的含义：地图上赭色的据点、红与绿的重试。
- 提示替换页面期间玩家漏掉了什么。

## 5. 审读者会做得不一样的设计选择（不算缺陷）

- 配装网格里灰掉的步进按钮是占满卡片高度的灰色块，标签与可用的一样是深色，于是不可用的控件成了它那一行里最深的东西，看着像被按下。裁图 `a01-asc-minus50-nn.png`、`a05-atl-grid.png`。
- 灰掉的主按钮（“请选择相邻地点”、“部队已在此地”、“战场物资不足”、“请选择本营或前营”、“起家战役已完成”、“请输入6位英文字母房间码”）是灰底粗深字，与可用的标签一样重。战役结束后“暂停”仍是白的。
- 战场画面上唯一的绿按钮是“返回共享战场”。
- 预留的空白带没用上时是空的：战场画面的状态行位置（约 37 px）、archive-summary-large-targets 里的提醒位置（约 50 px）、identity-write-rejected 的下三分之一、每个部队详情模态里约 85 px。
- 战场图例只说了绿、红、灰三种，地图上还有赭色据点（粮、铁、望、西芦苇渡）。
- 村里三个很小的红色小人（第 1 日与第 163 日位置相同）读起来像红色的“!”警示。裁图 `b22-gbs-redmark1-nn.png`。
- 窗口提示块偏低：标题上面约 27% 的高度，按钮下面 15%。
- 标签内部的空格：“第 1 / 1 份 · 第163日统一”、“0:03 / 30分”。
- 提示有三种形状：卡片下带一排按钮（档案）、按钮压在卡片上（主页与战场，F1）、窄的描边卡片带旁边的按钮（模态，F11）。
