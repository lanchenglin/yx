# 057 的证据：验收完（2026-12-15；小改动，按轻流程收尾）

Online-057“联机驱动读房间码输入框的量法改成‘贯通竖笔’、没人加入过的等待房间不再说‘对局中止’”。这是第一版按轻流程收尾的：用户 2026-12-11 看到整套检查还在跑就叫停了，2026-12-15 明确要求小改动能省的验证步骤就省、不要每版把整套走一遍。做过的是：改动与针对性的测试、一遍完整的检查（2026-12-11 的排练）、试构建与试跑、2026-12-15 的一次构建、落地、切换两个入口并读回、切换后网页驱动的冒烟与一次桌面尺寸的联机运行、看改到的画面、手写的短记录。省掉的写在下面第二段里。正式的验收条目在 `games/shanhe/ONLINE-ACCEPTANCE.md`；这一份只说文件夹里有什么。

## 已经做到的

- 源码与差异：改过的7个文件各一份（`ShanheGame.ts.txt` 等）与对056的差异（`*.diff`）。页面2处、驱动的自检8处、联机驱动12处、页面测试2处、探针9处、场景1处、服务端测试1处，共35处（`patch.txt`），再打一遍它会拒绝（`patch-again.txt`、`patch-canary.txt`）；没有增删。
- 检查只跑了一遍完整的——2026-12-11 在工作目录的副本里排练的那一遍（09:15:11到09:58:50，`checks.out`，启动输出 `rehearsal-launcher.out`）：全套247项（`rule-tests.tap`；页面48、联机客户端28、档案21、档案存储29、服务端21，各在 `stage/`），修复前对照正好1项失败（`before-fix.tap`，对照的四个文件在 `before/`），变异636条全部被发现（`mutations.txt`），strict（`strict.out`，故意写错的对照 `strict-control.out`），文字报告691个文本盒（`text-fit-report.txt`），读回清单1373条与056的逐条相同（`wrap-boxes.json`，排练之前量的 `measured-before-the-rehearsal.json`），驱动的自检与它拒绝的六份副本（`driver-check.txt`、`driver-check-missing.txt`、`kept-canary.txt`、`kept-canary/`），退出的金丝雀（`exit-canary.txt`、`exit-canary-*.log`），图标检查（`icons-check.txt`）。它自己的判定读出30 of 31（`checks.out` 末尾）——差的那一步是判定脚本里补丁那一行的预期还写着“056 patch:”；改过的判定脚本读31 of 31（`checks-read-again.txt`）。同一份补丁随后的“正式”那一遍（09:59开始）被用户叫停在变异505/636，它说到那里为止的输出在 `stopped-formal-run/`，没有重跑。
- 试构建与试跑，排在检查之前（2026-12-11；回执在根上以 `trial-` 开头，日志与读数在 `trials/`）。开发副本的试构建（07:53:49到07:54:55，`trials/trial-build.out`、`trials/trial-build-result.json`）之后，本地五个驱动在它上面各跑一遍：网页驱动479（11项）、360×640的480（62项、29屏）、默认尺寸的481（62项、29屏）、窗口482（21项、7屏）、全程战役483（153项、83屏），全部通过，没有一屏重拍（`trials/local-trials.log`、`trials/campaign-trial.log`）。联机驱动带着每一面旗子按验收用的两个尺寸各跑一遍：小屏484（08:08:50到08:36:13，`trials/online-touch-trial.log`）与桌面485（08:36:15到09:02:47，`trials/online-desktop-trial.log`），各366项、68屏、5115个标签，全部通过；两次的等待房间都以 `both-disconnected` 结束、页面上是新句子（整页 `trials/online-trial-touch-484-waiting-room-ended.png`、`trials/online-trial-desktop-485-waiting-room-ended.png`）。新那一段更早的一次单独试跑建不了房间，停在第2项之后（`trial-online-block-receipt.json`），原因没有细查。
- 读法与读数（`review/room-input/` 里是输入框单独裁出的图：探针的每次六张，联机运行的三张）。读法换了三次：先是“按字母”（小屏那一次试跑484带着它跑的），在真实构建上 `QAQAQA`、`QQQQAB` 读2.1（`probe-receipt-495.json`、`probe-receipt-496.json`，逐行的读数 `trials/probes-492-497.log`）；按字母内多数列去尾巴、按行宽找上下线，量过、放下；定稿的是贯通竖笔，带着它的探针在试构建导出上特意挑边界的码读了六次（`probe-receipt-498.json` 到 `probe-receipt-503.json`，`trials/probes-498-503.log`），都没有毛病。定稿的读法在32张真实截图上量过（`trials/compare-readings-final.txt`，工具 `trials/compare-readings-3.py.txt`、`trials/nine-pictures.py.txt`）：离输入框中间最远0.78个CSS像素、没有一处有毛病；外框的读数在其中7张上读2.1。头六次探针（486到491）没有跑起来（`trials/probes-486-491-that-did-not-run.out`，驱动的日志 `trials/probe-486-driver.log` 到 `trials/probe-491-driver.log`）。
- 构建（2026-12-15）：第一次停在Creator自己起子进程失败上（退出34，`spawn UNKNOWN`，13:22:20到13:23:22；`creator-build-first-try.json`、`build-057-first-try.log`、`build-057-first-try.out`），重试通过——退出36/passed（13:24:41到13:28:13；`creator-build.json`、`build-057.log`、`build-057-again.out`）。导出32个文件，只有游戏脚本包与056不同（`build-against-056.txt`、`export-056.sha256`、`export-057.sha256`）；游戏脚本包与试构建导出的逐字节相同。
- 落地（13:30:44，`land.log`）：补丁打到工作区之前，工作区里暂存副本有的59个代码文件与056检查过的那份逐文件相同（`workspace-before-the-patch.txt`）；打上之后与检查过的暂存副本逐文件相同（`workspace-against-stage.txt`、`restage-difference.txt`、`checked-stage.sha256`）；工作区上的全套247项通过（`rule-tests-on-the-workspace.tap`），页面、服务端、战斗、规则、联机客户端五个文件又各跑一遍（`workspace-*-tests.tap`），驱动的自检与图标检查通过（`workspace-driver-check.txt`、`workspace-icons-check.txt`）。
- 切换（13:31:10停、13:31:13两个入口应答，`switch-057.log`）：两个入口的容器换成 `shanhe-online-dev-057`、`shanhe-online-fresh-057`，数据目录与端口不变。脚本不动容器时的演练（`switch-057-read-only-rehearsal.log`；四天前的那一次 `switch-057-read-only-four-days-before.log`）。读回32行（`switch-readback.txt`，启动输出 `switch-readback.log`）。
- 切换后（主预览43146上；驱动是工作区里的，导出是057的）。网页驱动511：11项，通过（`shell-receipt-511.json`、`511-*.png`、`local-main.log`）。联机512：桌面1280×900、鼠标，只带 `--full` 与 `--waiting-room-ended`（`desktop-receipt-512.json`、`desktop-*.png`、`online-desktop.log`、`online-desktop-driver.log`、`online-desktop-launcher.out`）——139项、31屏、2278个标签，最小19号，通过；`battle-help-3`、`invalid-orders-explained`、`opponent-away-map` 三屏各拍了两次（标签在两张之间变了）；接续的是056的478留下的测试身份，凭据不进证据。
- 按玩家眼光看过（写下的原话在 `eye-057.json`）：七张图——`desktop-waiting-room-ended.png`、`review/room-input/desktop-typing.png`、`review/room-input/desktop-typed.png`，试构建上桌面485与小屏484的“房间已结束”整页与输入时的输入框（`trials/online-trial-desktop-485-waiting-room-ended.png`、`review/room-input/online-trial-desktop-485-typing.png`、`trials/online-trial-touch-484-waiting-room-ended.png`、`review/room-input/online-trial-touch-484-typing.png`）。其余画面没有逐张看，也没有与056的截图比对。
- 脚本（每个一份，名字后面加 `.txt`，在文件夹的根上）：补丁 `patch.py` 与 `make-patch.py`、测试的来源 `tests-057.py` 与 `make-tests-script.py`、变异清单 `mutate.py` 与 `make-mutate.py`、判定 `verify-checks.py`、检查与重跑 `checks.sh`、`rerun.sh`、`outputs.txt`、排练 `rehearse.sh`、排练之前的量法 `measure-before-the-rehearsal.py`、试跑 `trial-build.sh`、`trial-local.sh`、`trial-online.sh`、`trial-probe.sh`、构建 `build.sh` 与 `build-again.sh`、落地 `land.sh`、切换 `switch.sh` 与 `switch-readback.sh`、联机轻检查 `online-light.sh`、改开发副本的 `dev-057.py` 到 `dev-057-f.py`。归档 `archive-057-light.py.txt`、写记录 `records-057.py.txt`、写记忆 `memory-057.py.txt`。工作笔记 `working-notes.md`。
- 正式记录（2026-12-15，`records-057.py.txt`）：验收记录里加了057的一条，进度文件、README 与工作流文档各改几处（工作流多两条教训）。数字是从手边的输出里抄的，写之前每个都让脚本回问过它来自的文件，链接逐个查过。写入前的四份记录留在仓库外的 `records-before/`（`/tmp/shanhe-space-057/`）。

写这份记录的时候，这一个文件夹里有 317 个文件，其中 120 张图；写完多一个——写记忆的脚本 `memory-057.py.txt`。

## 没有做的（轻流程省掉的，如实写）

- 排练之后的第二遍“正式”检查：那一遍被叫停，没有重跑；排练那一遍就是这一版的检查。
- 切换前在临时静态服务上的六次本地运行、切换后的六个本地驱动：只留了切换后网页驱动的11项冒烟。本地五个驱动只在试构建导出上各跑过一遍（479到483）。
- 切换后联机的小屏尺寸与另外十二面旗子：只跑了桌面尺寸、只带 `--full` 与 `--waiting-room-ended`。小屏与那十二面旗子只在试构建导出上跑过（484、485）；两个构建的游戏脚本包逐字节相同。
- 真实构建上的文字读回（这一版的补丁不碰折行）；与056截图逐张比对。
- 为重流程写的脚本没有用上，留在 `heavy-flow-not-run/`（流程与各段运行的脚本、对照工具、写记录的 `heavy-flow-not-run/docs-057.py.txt` 与 `heavy-flow-not-run/docs-057-rest.py.txt`、`heavy-flow-not-run/facts-057.py.txt`、`heavy-flow-not-run/archive-057.py.txt` 等）。不要拿它们写记录。

## 过程里出过的错（都留着）

- 读法换了三次。第一次照056记录里的话改成“按字母”，在055与056的14张旧截图上读得对，就写进了开发副本；到真实构建上用探针一问，`QAQAQA`（Q与后面的A相触）与`QQQQAB`（四条尾巴成了多数）都读2.1（495、496）。旧截图上读对，是因为旧截图里没有这两种码。
- 头六次探针（486到491）没有跑起来：试跑脚本里 `SAMPLE` 先被用到、之后才声明 `global`，脚本编译不过，六次都停在找不到回执上（日志在上面“读法与读数”那一条里）。修了脚本从492重跑。
- 新那一段（`--waiting-room-ended`）的第一次单独试跑建不了房间（`room-create unavailable`），停在第2项之后（`trial-online-block-receipt.json`）。原因没有细查；随后带着全部旗子的两次（484、485）与切换后的那一次（512）里这一段都通过。
- 排练那一遍自己的判定读出30 of 31：差的那一步是判定脚本里补丁那一行的预期还写着“056 patch:”。改过的判定脚本读回是31 of 31（`checks-read-again.txt`）。
- 正式的检查（2026-12-11 09:59开始）被用户叫停在变异505/636（`stopped-formal-run/`）。
- 对照工具的排练（2026-12-11）里，我自己的排练脚本错了四次：十四条链接的名字没有拆开（工具一行没跑）、替身的图用了树里的名字、`runs/` 没有建、先建了目录又让脚本拒绝已有的目录。各次的目录都留在仓库外的 `scratch/` 里，没有进证据；三个对照工具本身没有改。
- 2026-12-15 构建第一次失败：Creator退出34（`spawn UNKNOWN`，它自己的子进程没有起来，与源码无关）。失败那次的运行目录留作 `shanhe-online-web-057-failed-1`，重试通过。
- 归档脚本 `archive-057-light.py` 第一次跑到探针的输入框截图时停下（那些图不在子目录里、名字带着屏名）；已经复制的48个文件逐个核对字节后跳过，第二次跑通。
- 探针日志末尾的汇总行写“0 of 5 probes failed”，实际每次各跑了六次（试跑脚本的计数少算一次）；以逐行的读数与回执为准。
- 写记录的脚本（`records-057.py`）试跑时有四处断言写错——网页驱动的回执没有截图清单、读数表的列认错两回、一个名字先后用成两种东西——都在写入之前断言停下，记录没有被写坏。
- 重流程的写记录脚本（`heavy-flow-not-run/docs-057.py.txt`、`docs-057-rest.py.txt`）第一稿写坏、重写后又改过几处，最终没有用上。
