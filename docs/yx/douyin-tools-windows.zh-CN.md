# Windows 安装抖音小游戏开发者工具与 `tmg`，WSL 继续运行工作台

适用于《回声闸门》的 **Windows 原生构建机**。这里的包是小游戏 CLI `tt-minigame-ide-cli`，入口为 `tmg`；不是普通小程序的 `tma`。**安装不需要 AppID、登录、预览或上传。** 本页的安装验证只检查本机工具，不表示某个小游戏账号已经获得开发、上传或发布权限。

## 为什么装在 Windows

Cocos Creator 3.8.8、可编辑工程和本机导出目录都在 Windows。把 IDE 和 CLI 装在同一 Windows 用户下，工程路径、图形窗口和将来的交互登录在同一侧。WSL 负责 Git、AI 工作台和运维学堂，不另装一套 CLI，不共享两套系统的账号配置。可以从 WSL 调用 `powershell.exe` 驱动 Windows 工具；执行 `npm.cmd`、`tmg.cmd` 前先 `Set-Location $env:SystemRoot` 或切到可信的 Windows 盘符目录，避免 CMD 的 UNC 当前目录警告。下列步骤直接在 Windows PowerShell 运行即可。

## 一、安装命令行

1. 在 PowerShell 检查 `node.exe --version`、`npm.cmd --version`、`npm.cmd prefix -g`，再执行 `Get-Command tmg.cmd -ErrorAction SilentlyContinue`。若已有工具，先检查其路径和版本，不要覆盖别人的可执行文件。
2. 在不含工程代码和 `.npmrc` 的新临时工作目录安装。`--global` 指当前 Windows npm 的全局前缀，不是 WSL，也不要求将依赖添加到游戏 `package.json`。本次使用当前用户的 `%APPDATA%\npm`。

   ```powershell
   $work = Join-Path $env:TEMP ('yx-tmg-install-' + [guid]::NewGuid().ToString('N'))
   New-Item -ItemType Directory -Path $work | Out-Null
   Push-Location -LiteralPath $work
   try {
     npm.cmd install --global --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org tt-minigame-ide-cli@2.1.2
     if ($LASTEXITCODE -ne 0) { throw '小游戏 CLI 安装失败' }
   } finally { Pop-Location }
   ```

3. 验证版本与子命令，**不要把帮助命令写成真正的登录或上传**：

   ```powershell
   Get-Command tmg.cmd
   tmg.cmd --version
   tmg.cmd --help
   tmg.cmd help login
   tmg.cmd help preview
   ```

   若新的 PowerShell 暂时找不到 `tmg.cmd`，可用 `$tmg = Join-Path (npm.cmd prefix -g) 'tmg.cmd'; & $tmg --version`。无需改执行策略或使用管理员 Shell。本次安装禁用了 npm 生命周期脚本；npm 对若干历史间接依赖给出了弃用警告。没有将警告当作安全审计结论，也未单独替换上游工具依赖。`--version` 仅看本机 CLI 版本；`tmg version [entry]` 是另一个命令，不用于验收安装。

## 二、安装配套图形 IDE

1. 打开[官方小游戏开发者工具下载页](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/developer-instrument-update-and-download)，在选定的发布版本下点 **Windows 下载地址**。本次固定 **4.5.7**，官方更新日期为 **2026-10-22**；页面注明 4.1.6 起不再支持早于 Windows 10 的系统。
2. 安装器单独存放，不放进 Git、Cocos 工程或小游戏构建包。使用 Windows 验证签名与版本，发布者须与官方发行相符：

   ```powershell
   $installer = 'D:\Downloads\DevTools-4.5.7.exe'  # 换成实际下载路径
   $s = Get-AuthenticodeSignature -LiteralPath $installer
   $s | Select-Object Status, @{n='Publisher'; e={$_.SignerCertificate.Subject}}
   (Get-Item -LiteralPath $installer).VersionInfo | Select-Object ProductName, ProductVersion
   Get-FileHash -LiteralPath $installer -Algorithm SHA256
   ```

   本次下载的安装器为 **382,587,368 字节**，SHA-256 为 `df88acfe15ab4155f662b37b5240f2e35ec6aaf6c548b507fbd45518610fe25b`；Windows Authenticode 返回 `Valid`，签名者为 `Douyin Vision Co., Ltd.`。SHA-256 是本次已验签包的记录，不是跨版本通用值。发现无效签名、异常发布者或已有目标目录时先停下核对。
3. 校验通过后运行官方安装程序。可使用向导选择独立空目录；若显示 UAC 或要求用户确认条款，请在 Windows 界面自行核对。不要从项目目录运行未知下载文件，不改变系统安全策略。

### 本机实际安装与验证（2026-12-02）

| 检查项 | 结果 |
| --- | --- |
| 主机 | Windows 10 64 位（build 19045）；使用 Windows 原生 Node `v24.21.0`、npm `11.19.0`，不是 WSL 的 Node。 |
| CLI | `tt-minigame-ide-cli@2.1.2` 装入当前用户的 Windows npm 全局前缀；`Get-Command tmg.cmd` 能找到，`tmg.cmd --version` 返回 `2.1.2`。打开、登录和预览子命令的 **help** 都正常退出。 |
| IDE | 官方 Windows 安装包识别为 NSIS，在目标目录此前不存在时安装到 `D:\DouyinDevTools`。安装器退出码 `0`，Windows 应用列表登记为「抖音开发者工具 4.5.7」。 |
| 启动验证 | 对 `D:\DouyinDevTools\抖音开发者工具.exe` 再次验签：`Valid`，同一发布者，主程序产品版本 `4.5.7.0`。直接启动后检测到一个可见窗口。这里只验证启动，不推断账号已登录。 |
| 未执行 | 未执行 `login`、`open <项目>`、`preview` 或 `upload`，未生成预览二维码、未提审或发布；没有改变 WSL 工作台配置。 |

本机选择固定 D 盘位置时使用的安装命令如下（**只适用于上述已验证的安装包**，已装好不必再跑）。在新临时目录复核安装包 SHA-256、版本及 Authenticode 后执行；`/D=` 放在最后。若需要人工确认，改用向导而非反复启动安装器。

```powershell
$dest = 'D:\DouyinDevTools'
if (Test-Path -LiteralPath $dest) { throw '目标已存在，不覆盖' }
$p = Start-Process -FilePath $installer -ArgumentList @('/S', "/D=$dest") -PassThru -Wait
if ($p.ExitCode -ne 0) { throw "安装器退出码 $($p.ExitCode)" }
$exe = Join-Path $dest '抖音开发者工具.exe'
(Get-Item -LiteralPath $exe).VersionInfo.ProductVersion
(Get-AuthenticodeSignature -LiteralPath $exe).Status
```

嵌套在 `D:\YXGames\EchoGates` 中的 Creator 场景是源工程，不是 IDE 的导入目录。**本次没有上传该工程或任何构建包。**

## 三、安装之后的权限边界

- **本机登录：**在已核实归属的 Windows PowerShell 中，官方 `tmg.cmd login -m` 或 `tmg.cmd login -e` 使用手机号或邮箱交互登录。只在官方交互里输入信息，不用带密码参数的命令，不发送验证码、Cookie、AppSecret、二维码、配置目录给他人。不要假设 GUI 和 CLI 一定共用会话。
- **本地导入：**先有针对目标小游戏 AppID 生成、通过静态检查的抖音构建目录（含 `project.config.json`），再在图形 IDE 导入。**不要把 Creator 源工程或 `web-mobile` 导出当作小游戏包。** 参见[构建和预检](douyin.zh-CN.md)。
- **远程预览：**官方明确 `tmg preview` 会**先传包到平台**再生成手机预览二维码。它不是纯本机检查，也不是登录码。每次以明确授权的 AppID、候选包和用途为准。
- **上传版本、提审、发布**是后续不同动作；本页未执行。见[发布流程和角色分工](douyin-release.zh-CN.md)。

## 四、官方本地模拟器：窗口隔离与证据链

以下是 Windows IDE 4.5.7 本地测试中实际遇到问题后整理的通用流程；不是新游戏自动验收通过的证明。继续使用[专用测试 ID](../../config/douyin-local-test.json)，不调用远程预览、上传、提审或发布。`douyinide` 与早期 `tmg` 是不同命令入口，先检查已安装版本的帮助，不猜参数。

### 先固定项目，再操作窗口

1. **先协调占用。** 多个游戏/会话可能同时使用同一个官方 IDE 和测试身份。测试前查看窗口列表；发现其他人在操作模拟器、路径或运行时不一致，先停本次输入并协调，不关闭别人的窗口、重启整个 IDE 或清共享缓存。
2. `check-ide-status` 只核对在线/登录是否有效，不打印账号信息。`get-project-windows-info` 按规范化后的完整项目路径匹配，不凭窗口焦点或相同 AppID 猜项目。此版本返回路径在 `codeWindows[].project.uri.fsPath`，窗口号为 `id`。
3. 没有匹配窗口时才用 `open-project-window --path <含 project.config.json 的目录> --type microgame` 导入。返回 `ok:true` 后重新查询真实窗口号；**不要硬编码上次的窗口号或会话 ID**。
4. 后续截图、探针、点击和本地编译始终传同一窗口号。若探针会话与窗口元数据不符，停止点击；不要把其他窗口的正常画面或失败记给本项目。

在 Windows PowerShell 中（项目路径与窗口号替换为本次查询结果；命令在 WSL 调用 PowerShell 时先切到 Windows 可信目录）：

```powershell
Set-Location $env:SystemRoot
$cli = (Get-Command douyinide.cmd -ErrorAction Stop).Source
# 先在本机核对状态与路径，不把原始返回整份公开。
& $cli check-ide-status -c ClaudeCode
& $cli get-project-windows-info -c ClaudeCode
# 无匹配窗口才导入，之后再次查询窗口号。
& $cli open-project-window -c ClaudeCode --path 'D:\YXBuilds\MyGame-local\build\bytedance-mini-game' --type microgame
```

`-c` 使用当前客户端产品名，同一任务保持不变；授权弹窗被拒绝后停止，不能改名绕过。

### 截图超时与引擎探针的两个边界

- **截图超时不必然是游戏卡死。** 曾观察到模拟器 `document.hidden === true` 时截图连续超时，而存储探针仍能响应。先用只读表达式确认可见状态，再由操作者恢复窗口；必要时通过官方 `open-project-window` 重新打开**同一项目**。这可能重新启动游戏，不能假定旧状态还在。
- 恢复后重新确认路径/窗口，等实际游戏首帧出现，再取新的截图和状态基线。白屏、加载动画、Cocos 启动画面都不算游戏首帧。不要无限重试截图，也不要写 `document.hidden`、切换运行时或禁用平台检查来伪装恢复。
- **`globalThis.cc` 为 undefined 不等于游戏未加载。** 官方 QA 表达式可能运行在外层 Webview，而 Cocos 在内部运行上下文。若画面已正常且有场景加载日志，优先读取项目明确提供的只读状态；取不到时，可结合**当前游戏自己的存档键**、相关 console 增量与截图验证可观察结果。不得遍历所有游戏存储，或调用内部加分/通关/写存档函数。
- 存档只能证明已持久化的字段，不能独自证明飞行、暂停或实时计分正确。证据不覆盖的行为就记未测/未确认，不用一份旧存档代替实时状态。

可见性诊断示例（先将查询并核对过的真实窗口号赋给 `$windowId`，不使用固定示例号）：

```powershell
if ($null -eq $windowId) { throw '先查询并核对目标项目的窗口号' }
$probe = 'JSON.stringify({hidden:document.hidden,cc:typeof globalThis.cc,tt:typeof tt})'
& $cli miniapp-execute-js -c ClaudeCode --window-id $windowId --js $probe
& $cli miniapp-image-screenshot -c ClaudeCode --window-id $windowId
```

只记录白名单结果，**不要输出完整 `location.href`、启动参数、账号资料或原始全局对象**：其中可能带身份和会话字段。出现 CLI 超时或窗口重建时重新定位，不把命令返回 0 当作业务成功。

### 每次点击都要有前后证据

1. 保存操作前截图及 `imageSize`、`layoutViewport`、`screenshotScale`，读同项目状态基线。小游戏不用小程序的 Page/selector/`backendId` 流程。
2. 按 `cssX = imageX / screenshotScale.x`、`cssY = imageY / screenshotScale.y` 换算截图上的按钮坐标，使用 `miniapp-tap --x ... --y ...`。不要把 Web 390×844 中的旧按钮坐标直接用于原生安全区缩放后的画面。
3. action 后**立即截图**，再读同类探针或日志增量。记录操作和结果，检查截图可见内容。短暂过场或截图未及时更新时再确认稳定帧；不把单次旧截图当最新状态。
4. 暂停可对照间隔截图与状态，重开要核对箱数/分数等重置，`simulator-refresh` 后等真实首页再核对持久化。刷新、重新打开、重新编译都会使旧画面基线失效。
5. 共享测试 ID 下不清全局缓存、不删除其他游戏存档；使用每款游戏独立命名的存储键。测试完成可将自己的游戏暂停，不退出整个 IDE。

### 报告范围，不夸大通过

- 分开记录：**构建 / 静态包 / 模拟器基础流程 / 模拟器全模式 / 手机真机**。基础流程一般应覆盖首帧、真实输入、一个完整结算、重开与重载存档；是否测过成功/失败、不同班型、连续关卡、侧边栏往返和听感都单列。
- 可见安全区只证明本次模拟设备，不覆盖其他刘海屏或真机。侧边栏按钮可见不等于跳转和回访通过。
- 保存首次失败与后续恢复原因，不覆盖旧失败回执。console 的历史警告也保留；后一次读取为空不能倒推此前没有警告。每款游戏的截图、回执只提交到游戏分支，main 只保留本节通用流程。

## 卸载与排障

- 只移除 CLI：在 Windows 运行 `npm.cmd uninstall -g tt-minigame-ide-cli`，再用 `Get-Command tmg.cmd -ErrorAction SilentlyContinue` 核对。不要同时删除 npm 全局目录、Node、游戏工程或 WSL 工作台。
- 只移除图形 IDE：Windows「设置 → 应用」选择对应的**抖音开发者工具**卸载。登录状态、个人配置或项目数据是否清理由使用者决定；不写脚本递归删除个人目录。
- 获批主体不等于已有具体游戏 AppID、获准测试设备或具备上传权限。CLI 可启动也不证明远程预览已通过。

来源：[官方小游戏 CLI 文档](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/development-assistance/ide-cli) · [Windows IDE 下载与更新](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/developer-instrument-update-and-download) · [npm 版本 2.1.2](https://www.npmjs.com/package/tt-minigame-ide-cli/v/2.1.2)。
