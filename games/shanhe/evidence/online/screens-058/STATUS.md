# 058 的证据：验收完（2026-12-15；小改动，按轻流程）

Online-058“出征配置页每个步进器下面的‘拥有 6500’写成与页眉一致的‘拥有 6,500’”。第二版按轻流程收尾的，也是第一版从头到尾都按轻流程做的（057 是整套流程做到一半改走轻流程收尾的）：用户 2026-12-15 要求小改动能省的验证步骤就省、不要每版把整套走一遍。做过的是：量数、改开发副本、在它上面问档案与页面两个测试文件和修复前对照（另有两种故意写错的页面）、strict、驱动自检，一次构建，落地并在工作区跑全套，切换两个入口并读回，切换后跑网页驱动与全程战役（全程战役才画到改的那一行），放大看那一行，手写的短记录。省掉的写在下面第二段里。正式的验收条目在 `games/shanhe/ONLINE-ACCEPTANCE.md`；这一份只说文件夹里有什么。

## 已经做到的

- 源码与差异：改过的2个文件各一份（`ShanheGame.ts.txt`、`archives.test.mjs.txt`）与对057的差异（`ShanheGame.ts.diff`、`archives.test.mjs.diff`）。页面是三行注释加两行代码换掉原来的一行；测试文件多一行 import、两行常量（页面自己的 `f`），助手改了一处（把 `f` 与量法交给编辑器），多两项测试。
- 量过的数（`f8-measure.txt`，工具 `f8-measure.mjs.txt`）：用仓库里的估算器（Noto Sans SC 与 Arial、拉丁部分各 ±5%，六种读法）量这一行在 20 号里的宽度——“拥有 6,500”94.4（最宽的一种 98.4），放得下 104；“拥有 10,000”“拥有 11,400”105.5（最宽 110.1），引擎会画成 19 号（Arial 再宽 5% 时 18 号）；不带逗号的五位数（“拥有 11400”与“拥有 99999”同宽）100.0，只有 Arial 再宽 5% 那一种读法会被画成 19 号，那是 057 就有的。一份存档每种资源最多存 11,400（议事厅与粮仓都六级）。
- 开发副本上的问答（`questions-launcher.out` 是启动输出）：档案测试 23 项全过（`archives-tests.tap`，比 057 多 2 项）；页面测试 48 项（`pages-tests.tap`）。修复前对照——057 的页面配 058 的测试——正好是新增的 2 项失败（`before-fix.tap`；对照的页面测试在 `before/pages-tests.tap`，48 项全过）。页面故意写成“总带逗号”：第 2 项新测试失败（`wrong-always-archives.tap`）；写成“从不带逗号”：两项都失败（`wrong-never-archives.tap`）。strict 通过（`strict.out`），驱动的自检通过（`driver-check.txt`；三个驱动这一版没有改）。
- 构建（`creator-build.json`、`build-058.log`、启动输出 `build-launcher.out`）：一次通过，Creator 退出 36，14:29:57 到 14:32:04。导出 32 个文件，只有游戏脚本包与 057 不同（`build-against-057.txt`、`export-057.sha256`、`export-058.sha256`）。
- 落地（`land.log`）：动工作区之前，基线的 59 个文件在工作区里都是 057 的（`workspace-before.txt` 是空的：没有一个不是；基线的指纹在 `base.sha256`，开工时工作区的对照在 `workspace-at-start.txt`）；开发副本改的正好是这 2 个文件；换上之后工作区与开发副本逐文件相同（`workspace-against-dev.txt` 是空的）；全套 249 项通过（`rule-tests-on-the-workspace.tap`）；驱动的自检与图标检查通过（`workspace-driver-check.txt`、`workspace-icons-check.txt`）。
- 切换（`switch-058.log`）：14:34:18 停、14:34:21 两个入口应答；容器 `shanhe-online-dev-058`、`shanhe-online-fresh-058`，数据目录与端口不变。不动容器的演练（`switch-058-read-only-rehearsal.log`）。读回 32 行（`switch-readback.txt`，启动输出 `switch-readback.log`）。
- 切换后（主预览 43146 上；驱动是工作区里的，导出是 058 的；本地练习，不建身份、不建容器）。网页驱动 514：11 项，通过（`shell-receipt-514.json`、`shell-driver.log`）。全程战役 515（390×844）：153 项、83 屏、5861 个标签，最小 19 号，通过，没有一屏重拍（`campaign-receipt-515.json`、`campaign-driver.log`）；启动输出与收尾在 `after-switch.log`、`after-switch-launcher.out`。全程战役一共留了 83 张图，这里只取画到改的那一行的两屏：`saved-expedition.png`、`overbudget-expedition.png`，五行都读作“拥有 6,500”“拥有 933”“拥有 6,500”“拥有 3,704”“拥有 6,500”，20 号。整份运行留在仓库外的 `/tmp/shanhe-space-058/runs/`。
- 按玩家眼光看过（写下的原话在 `eye-058.json`）：`saved-expedition.png` 整页一张，和两张放大五倍的裁图 `review/caption-saved-expedition.png`、`review/caption-overbudget-expedition.png`（工具 `crop-caption.py.txt`）。其余画面没有逐张看，也没有与 057 的截图比对。
- 脚本（每个一份，名字后面加 `.txt`，在文件夹的根上）：`setup.sh`（基线与开发副本）、`dev-058.py`（改动）、`ask-archives.sh`、`dev-tests.sh`、`remake.sh`（开发副本、修复前对照与两种写错的页面）、`build.sh`、`land.sh`、`make-switch-scripts.py` 与它生成的 `switch.sh`、`switch-readback.sh`、`after-switch.sh`、`archive-058.py`、`records-058.py`、`memory-058.py`。这是轻流程用到的全部脚本，下一版可以照搬。工作笔记 `working-notes.md`。
- 正式记录（`records-058.py.txt`）：验收记录里加了 058 的一条，进度文件、README 与工作流文档各改几处（工作流多一条教训）。数字是从手边的输出里抄的，写之前每个都让脚本回问过证据里的文件，链接逐个查过。写入前的四份记录留在仓库外的 `records-before/`（`/tmp/shanhe-space-058/`）。

写这份记录的时候，这一个文件夹里有 59 个文件，其中 4 张图；写完多两个——这一份与写记忆的脚本 `memory-058.py.txt`。

## 没有做的（轻流程省掉的，如实写）

- 变异清单：没有加条目，也没有整份跑。这一行在清单里没有锚点；两种写错的写法（总带逗号、从不带逗号）就是它的变异，各问了一次。
- 试构建与试跑、整遍检查的排练、“正式”那一遍检查：都没有。构建只有一次，就是这一版的构建。
- 开发副本上没有跑全套：只问了档案与页面两个测试文件（全套在落地时于工作区跑）。
- 切换前临时静态服务上的本地运行、切换后的本地 360×640 与默认尺寸两个驱动和窗口驱动、联机的几次运行：都没有。联机驱动也画到这一行（它的 `archive-supplies-large-targets` 等几屏），这一版没有在真实构建上让联机驱动画它。
- 真实构建上的文字读回、与 057 截图逐张比对：都没有（这一版不碰折行；全程战役 83 屏的标签与字号都读过，没有一屏有缩小的字）。
- 一万以上的写法（“拥有 11400”）在真实构建上没有画过：全程战役的档案存到六千五，只在测试里读过。

## 过程里出过的错（都留着）

- 测试的夹具造了三次都不成，存在 `logs-first-try`、`logs-second-try`、`logs-third-try` 一带的输出里（仓库外）：石料 11600——“存档无效：stone超出整数范围”；把议事厅和粮仓升到六级——“资源账本不守恒”；拿封存好的档案铺开改数——“摘要与最终战役状态不一致”。最后不造存档：真编辑器带战役自己的档案，那一行的式子从页面源码里取出来单独问。
- 第二项新测试第一版把式子只读了一次（`owned` 没给），拿结果当函数用（“line is not a function”）。
- 我自己的命令错了四次：docker 挂载时漏了 `/game`（四份空输出，留在仓库外的 `logs/wrong-mount-third-try/`）；一条 `&&` 长链中途停在挪文件上，后面的步骤对着不存在的目录跑；把 058 的量数脚本写进了 057 的工作目录（已挪回）；把 node 的“找不到模块”当成了读数（十八行，留在仓库外的 `logs/f8-measure-first-reading.txt`）。从那以后每一步写成脚本文件再跑。
- 量数的第一张表里是“拥有 11,600”（054 的笔记里的数）；存档每种资源最多 11,400，重新量过。证据里只有第二张表。
- 生成切换脚本的生成器改了三遍（数的是行数不是出现次数；注释里提到的别的版本号）。
- 写记录的脚本空跑四次，每次停在我在脚本里的一处错上：格式化字符串里带着页面自己的 `{f(owned)}`；“页面一行”写了两遍；README 里一个链接套在另一个链接的文字里（查链接的办法原先看不出，现在先查这一种）。写入之前都停下了，记录没有被写坏。
