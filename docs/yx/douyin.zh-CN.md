# P2 离线准备：从既有 Cocos 工程到抖音小游戏导入目录

**`preflight` 只检查本地输入；`build` 和 `verify` 分别验证匹配版本的 Creator 构建和导出目录的抖音结构。** 它不把 HTML 游戏转换成 Cocos 工程，不安装编辑器，也不启动开发者工具。没有真实 Creator、项目方 AppID、授权设备的一次 fixture 测试，在 P2-11/15 的模拟器、真机和引擎选型栏均应记为 **未测**。按[技术审查](architecture.zh-CN.md)和[停线条件](roadmap.zh-CN.md#开工顺序与停线条件)，此处不开发平台广告、批量打包或上传，不替代 P0-05。

真正上架前另见[发布流程、材料交接表与脱敏填写模板](douyin-release.zh-CN.md)。本页只验构建和静态目录，不操作控制台。

开发机分工、Windows 工作副本和 WSL 路径说明见[Windows 编辑构建 / WSL 工作台](windows-wsl.zh-CN.md)。

## 还在等 AppID：先做只读预检

在仓库根目录运行，`--project` 指向要交付的实际工程副本。`--creator` 和 `--profile` 均可省略；只传已有的本地文件，不要填占位 AppID。

```bash
python3 -I -B tools/yx/douyin/douyin.py preflight --project "$COCOS_PROJECT" --creator "$CREATOR"
# 已有构建面板导出的配置时追加：--profile "$BYTE_PROFILE"
```

预检只看工程的 `creator.version` 是否锁定到 3.8.x 补丁号、`assets/` 下是否有保存的 `.scene`、指定编辑器的静态版本以及 profile 的目标、平台配置和 AppID **格式**。不执行工程代码，不启动 Creator（包括 `--version`），不写文件、不联网、不读取账号。WSL 可用 Linux Python 和 `/mnt/d/...` 本地路径：对 Windows `.exe` 只用系统 `wslpath` 和默认 C 盘的系统 PowerShell 读取 PE 产品名及版本，不用安装 Windows Python。没有受支持的静态探测时记 `unverified`；也可省略 `--creator`，明确记为 `not_checked`。

stdout 只给一行 JSON，按各项状态和 `next` 行动，不回显 AppID、路径或配置原文：

| `status` / 退出码 | 含义及下一步 |
| --- | --- |
| `incomplete` / `3` | 材料未齐。`profile: not_provided` 表示未传配置，`missing_appid` 表示平台配置存在但 AppID 未填；等项目方取得 AppID 后导出 profile。未核验编辑器时，在构建机确认精确版本。 |
| `invalid` / `1` | 实际错误，如工程缺少场景、编辑器版本不符、显式传入的文件不存在、profile 目标或 AppID 格式错误。先修复，不按「等 AppID」处理。 |
| `inputs_checked` / `0` | 本地输入检查通过，可以另行尝试 `build`；不证明 AppID 归属或构建模块可用。构建、产物验证、模拟器、真机仍全部 `not_run`，不代表可发布。 |

## 构建一个本地测试目录

1. 在**构建机本机**准备 Python 3.9+、已安装且可正常运行的 Creator **3.8.x**（含抖音小游戏构建模块）、已保存场景的可信工程副本。工程 `package.json` 的 `creator.version` 必须精确到补丁号。先关闭该工程的编辑器实例；Creator 打开工程可能更新 `library/` 等缓存，不能把它当只读操作，也不应执行未知工程的扩展。不要在带工作台密钥的环境里运行游戏构建。
2. 在相同版本 Creator 的「项目 → 构建发布」选择「抖音小游戏」，设定已有游戏 AppID、方向、参与构建的场景和初始场景，**Export** 当前平台配置 JSON。不要填示意 AppID 代替项目方配置。配置应有 `platform: "bytedance-mini-game"`，AppID 位于 `packages["bytedance-mini-game"].appid`。不要用导出的 Web ZIP、微信配置或独立的 `cocos-cli`。
3. 显式指定 Dashboard 安装的 **CocosCreator 可执行文件**（macOS：`.app/Contents/MacOS/CocosCreator`；Windows：`CocosCreator.exe`）。版本由安装元数据读取：macOS 的 `Info.plist`、Windows 的文件 ProductVersion，或解包布局中的 `resources/app/package.json`。其余布局只在编辑器 `--version` 给出可确认的 3.8.x 时继续；无法确认则停，不从目录名猜版本或自动升级。Windows 请在原生 Python 下传入本机路径，勿从 WSL 拼接 Windows 编辑器与 Linux 工程路径。Creator 命令行仍可能需要图形会话/许可证，Linux 工作台容器不是承诺可用的构建机。

从仓库根目录运行（Shell 示例；变量均指向**本机**的实际路径）。`OUT` 是一个**尚不存在**的运行目录；父目录预先创建且由当前用户独占，路径取物理路径。为兼容编辑器，建议输出路径只用 ASCII 且不含空格。

```bash
python3 -I tools/yx/douyin/douyin.py build \
  --project "$COCOS_PROJECT" --creator "$CREATOR" --profile "$BYTE_PROFILE" --out "$OUT"
```

工具不转发原配置的 `dest`、`buildPath`、`logDest`、任意插件或 CLI 字符串；按最小离线样板复制 `scenes`、`startScene`、`debug`、`md5Cache`、`startSceneAssetBundle`、平台 `appid` 和 `orientation`，生成独立的 `config.json`。原配置保留不动。**这不是任意 Build 配置的无损重放器**：远程 Bundle、自定义导出布局、独立引擎包等需另行适配，不能改生成物凑通过。使用本地场景/资源、默认导出模板和内置引擎；关闭对于本样板不必要的项目级构建扩展。

工具调用 `CocosCreator --project <源码> --build configPath=<本次配置>`，只接受官方成功码 **36**。`0`（包括只启动了编辑器）、`32`（参数错）、`34`（构建错误）和其他退出码都失败，即使目录内已有文件。CLI 自己只有在**构建及静态检查都通过**时才返回 `0`。

- **构建卡住时**：从终端提示的本次目录查看 `creator.log`（原始 stdout/stderr）。`build` 默认最多等待 Creator 构建进程 1800 秒；首次导入资源较慢时可在上面的命令末尾加 `--timeout-seconds 3600`（整数 1–86400，不含版本探测和构建后的静态检查）。超时或中断等待时，POSIX 终止本次构建进程组；Windows 仅终止直接启动的进程。重试前确认没有遗留的编辑器或后台进程仍占用工程，尤其是在 Windows 上。
- **失败后**：已进入构建阶段的失败会在 `OUT/failure.json` 留下失败阶段 `creator` 或 `verify`、首个错误和 Creator 退出码（未取得为 `null`）。保留 `creator.log`、本次配置和可能不完整的 `build/`；即使有 `game.js`，也不要当作成功包。修复后选择**新的同级 `OUT`**，不要清空、覆盖或导入旧目录。前置检查失败不会新建运行目录，此时看终端错误即可。日志、配置和报告可能含 AppID、本机路径等，分享前先脱敏。

没有 `--force`、清理或递归删除。已有目录（即便是空目录）、文件、链接、带链接的父目录、源码及其上下级、根目录、家目录、编辑器可执行文件所在目录树、含 `..` 或 `;`/`=` 分隔符的输出路径均拒绝。新建目录为独占创建；仅对可信、无其他进程并发改写的项目/路径使用，不是运行不可信插件的沙箱。

## 已有导出只做静态验证

```bash
python3 -I tools/yx/douyin/douyin.py verify "$OUT/build/bytedance-mini-game" --expect-appid "$GAME_APPID"
```

`verify` 不执行 JS、不启动引擎、不写包，成功时向 stdout 打印 JSON。可用在开发者从 Creator 手动导出的目录；省略 `--expect-appid` 只检查非空 `tt` 格式，不能推断身份、所有权或访问权限。不要把 stdout 重定向到包内、已有源码或日志上。`build` 另外在**包外**保存 `report.json`：引擎版本、目标、导入路径、启动场景、Creator 退出码、按相对路径排序的文件清单、字节数和 SHA-256。字节数是未压缩本地文件总量，不是平台计算的包体限额。

| 检查位置                                 | 检查什么                                                                                                                                                                                                                               | 不能据此认定什么                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `project.config.json`                    | 开发者工具工程根、`appid`、声明的 `compileType`；若有 `miniprogramRoot` 或 `srcRoot`，解析包内相对路径                                                                                                                                 | AppID 不从 `game.json` 取，也不因匹配就算账号获权                                             |
| 游戏根的 `game.json`、`game.js`          | 运行配置可解析、方向、分包根内有文件；无 Web `index.html`；入口字面量 `require` 的本地模块存在，在入口或其直接依赖中可见 `tt` API 标记                                                                                                 | 两个 JSON 的文件名在其他平台也能出现；`require`/`tt` 静态标记不是执行或鉴伪证明               |
| `src/settings[.hash].json` 及本地 Bundle | `engine.platform` 为 `bytedance-mini-game`、`CocosEngine` 为 3.8.x（构建时还核对补丁号）、`launch.launchScene` 在 `assets` 或声明分包中的 `config[.hash].json` 场景表内、该 Bundle 有导入资源数据；拒绝越界引用、符号链接及远程 Bundle | 不证明每个动态加载/资源 UUID 可解析、首帧可玩或离线网络行为正确；自定义引导脚本可能被保守拒绝 |

**实际导入的是含 `project.config.json` 的目录**，不是 `OUT`，不是 `game.json` 文件、父级 `build` 或 Web 预览 URL。参照[上游抖音验收](../plugin-beta-testing.zh-CN.md#3-抖音小游戏)分开记录：

- **官方抖音游戏开发者工具模拟器**：记录工具/基础库版本和同一份报告，确认目标与 AppID；实际运行后检查首帧、点击三次、重置、再点一次、退出重进、前后台切换和控制台错误。用项目的实际玩法替换计数断言。不要关掉平台校验来回避错误。
- **授权真机**：由项目方按当前平台允许的预览方式操作，记录机型、系统、抖音/基础库版本，重做上一步并验证存储恢复。若需要额外授权或传输而尚未获准，停在导入目录，不代为执行。模拟器通过不等于真机通过。
- **记录**：分别记 `Creator 构建 / 静态结构 / 模拟器 / 真机` 的 `通过 / 失败（首个错误） / 未测（缺少条件）`；另存工程版本、工具版本、许可证和脱敏日志。不运行 `tmg` 上传，不触发提审、发布或广告回调。

**下一步最少需要什么**：当前开发机已有 Windows Creator 3.8.8 和[可信单场景工程](../../games/echo-gates-cocos/)。做 P2-11/14 的下一道验收，需要项目方创建小游戏、在本机提供带真实 AppID 的同版本抖音构建配置（不需要平台账号密码）。继续 P2-13/15 时，才需要项目方可用的官方开发者工具、授权测试设备及该游戏的测试激励视频位；按[激励视频真机验证清单](rewarded-video.zh-CN.md#验证边界)记录结果。体验版反馈、隐私材料和审核回执由项目方另行留存；没有回执就不能记为审核通过。

## 游戏模板可共用的小接口（可选）

[platform.js](../../tools/yx/douyin/platform.js) 是可复制到**游戏工程**的 ES 模块示例，绝非需要发布的新 SDK。建议模板把 `createGamePlatform("游戏名.v1")` 的结果注入玩法控制器，禁止业务代码直接用 `tt.*`；Web 替身走相同接口，fixture 可显式注入第二个参数 `host`。不要把 DOM 事件绑定或平台登录写进计分逻辑。

- `read(key): string | null`、`write(key, nonEmptyString): boolean`：支持 `tt` 同步存储及 Web `localStorage`。`write` 返回 `false` 表示仅本次会话缓存，不能向玩家承诺重进后恢复。数据版本及解析/校验归游戏。
- `onVisibility(visible => …): unsubscribe`：前台 `true`、后台 `false`，Web 映射 `visibilitychange`。可接暂停、静音、保存；销毁场景时取消订阅。
- `login(): { result, cancel }`：仅在玩家主动选择时调用；`result` 最终为 `{kind:"code", code}` 或 `{kind:"guest", reason}`。取消、拒绝、超时、API 缺失都能继续游客玩法；`cancel()` 只取消本地等待。临时代码不是登录凭证交换的完成证明，不记录、不存储、不上传；不因登录失败锁住游戏。此处未实现音频 SDK 或广告。

## 回归与依据

```bash
python3 -I -B tools/yx/douyin/test_douyin.py -v   # Python stdlib，POSIX 假编辑器进程
node --test tools/yx/douyin/platform.test.mjs    # Node 22，Web / tt 替身，无平台调用
```

临时 fixture 故意让假编辑器写出外观完整的目录后挂起或返回失败码，以验证不会误报成功；检查超时后保留日志与失败原因、POSIX 同组子进程不能继续写入，以及换新目录可重跑。其他用例覆盖版本不匹配、Web/微信目标、缺少启动资源/分包、路径与输出防覆盖、存储失败和取消/迟到的登录回调。这些文件不是可运行的生产游戏，不入库为示例包。

依据：[预装锁定清单](../../config/preinstalled-plugins.json)中的 `cocos-creator` 0.1.1 和 `douyin-minigame` 0.1.2；已比对发布包 SHA-256 并阅读其 Skill。它们是用法说明，不是导出器。另见 Creator 3.8 官方[命令行发布](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-in-command-line.html)、[发布到抖音小游戏](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-bytedance-mini-game.html)和[新版 settings 结构](https://docs.cocos.com/creator/3.8/manual/en/release-notes/build-template-settings-upgrade-guide-v3.6.html)。
