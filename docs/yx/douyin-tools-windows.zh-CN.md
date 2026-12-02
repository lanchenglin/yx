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

## 卸载与排障

- 只移除 CLI：在 Windows 运行 `npm.cmd uninstall -g tt-minigame-ide-cli`，再用 `Get-Command tmg.cmd -ErrorAction SilentlyContinue` 核对。不要同时删除 npm 全局目录、Node、游戏工程或 WSL 工作台。
- 只移除图形 IDE：Windows「设置 → 应用」选择对应的**抖音开发者工具**卸载。登录状态、个人配置或项目数据是否清理由使用者决定；不写脚本递归删除个人目录。
- 获批主体不等于已有具体游戏 AppID、获准测试设备或具备上传权限。CLI 可启动也不证明远程预览已通过。

来源：[官方小游戏 CLI 文档](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/development-assistance/ide-cli) · [Windows IDE 下载与更新](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/developer-instrument-update-and-download) · [npm 版本 2.1.2](https://www.npmjs.com/package/tt-minigame-ide-cli/v/2.1.2)。
