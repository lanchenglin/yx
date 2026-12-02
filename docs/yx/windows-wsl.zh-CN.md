# 开发环境：Windows 编辑和构建游戏，WSL 运行 AI 工作台

**Windows 负责编辑和构建游戏，WSL 继续运行 AI 工作台。** 这是本项目在一台 Windows + WSL2 机器上的分工，不是说抖音小游戏必须用 Windows。Creator 3.8 也有官方 macOS 版；另一台受支持的构建机可以替代 Windows，但要使用与工程匹配的编辑器版本。

| 在哪里做 | 负责什么 | 不要混用 |
| --- | --- | --- |
| Windows 原生桌面 | 用 Cocos Creator **3.8.8** 打开[《回声闸门》工程](../../games/echo-gates-cocos/)，编辑主场景，构建 Web Mobile 或已配置的抖音目标。之后用官方抖音开发者工具导入小游戏目录、扫码真机调试。 | `CocosCreator.exe` 是编辑器，不是 Dashboard 或 `cocos-cli`。Web 导出只能作为开发验收，不能拿来提交抖音。 |
| WSL2 / Linux | Git、Docker Compose、[工作台](http://127.0.0.1:43120/)、模型调用、热榜灵感库、沙箱、批次及回归。可在独立回环地址打开 **Windows 构建完成的 Web 产物**做试玩。 | 不把编辑器塞进 Daemon 容器，不挂宿主整个 C/D 盘，不给导出的游戏模型密钥或工作台密码。 |

## 从 Git 到可编辑工作副本

1. 游戏源文件在 `games/echo-gates-cocos/`，其中 `assets/Main.scene` 是入口，`.meta` 与脚本一起受版本控制。Windows 工作目录示例为 `D:\YXGames\EchoGates`；同一个目录在 WSL 下是 `/mnt/d/YXGames/EchoGates`。
2. 如果在 Windows 上也克隆了本仓库，直接在 Creator 中打开该克隆的 `games\echo-gates-cocos` 即可。如果使用从 WSL 导出的独立副本，**首次只复制到全新空目录**。已有工作副本可能含未回写的场景，不要覆盖、不要镜像删除。
3. 在 Windows 打开工程目录，然后在资源面板双击 `assets/Main.scene`，保存场景。回写前关闭该工程、先比较差异，把有意修改的 `assets/`、对应 `.meta` 和必要 `settings/` 带回 Git。`library/`、`temp/`、`local/`、`profiles/`、构建目录及日志是本机生成物；不要让两个系统同时写同一个打开中的工程。
4. 在 Windows 原生 PowerShell/Node 中传 **Windows 绝对路径**，构建输出放到工程之外的全新目录。WSL 需要传参给 Windows 工具时使用 `wslpath -w` 或显式 `D:\…`，不要让 Creator 把 `/mnt/d/...` 当项目路径。不同目标分目录，复验时不用旧包。

## Windows 复建 Web Mobile（无需 AppID）

安装原生 Windows Node.js，并关闭**这个工程**的编辑器窗口。下例是 PowerShell 命令，`$repo` 替换为本机仓库根路径（也可以是指向 WSL 仓库的只读共享路径）；`--out` 的父目录必须已存在。脚本从真实 Creator 进程取退出码 `36`，并核对本次产物的引擎、目标、场景 UUID 和本地资源，不靠“生成了 HTML”判定成功。

```powershell
$repo = 'D:\src\yx'  # 示例；改为实际位置
$project = 'D:\YXGames\EchoGates'
$editor = 'D:\CocosEditors\Creator-3.8.8\CocosCreator.exe'
$buildRoot = 'D:\YXBuilds'
New-Item -ItemType Directory -Path $buildRoot -Force | Out-Null
$out = Join-Path $buildRoot ('echo-gates-web-' + [guid]::NewGuid().ToString('N'))
& node.exe (Join-Path $repo 'tools\yx\cocos\build-web-mobile.cjs') --project $project --creator $editor --out $out
if ($LASTEXITCODE -ne 0) { throw "构建未通过，检查 $out 内的 result.json / 日志" }
```

在 WSL 的仓库根用装有 Python Playwright 和本机 Chrome 的环境验收**输出的** `build/web-mobile`。脚本建临时回环静态服务，真实发送触屏输入，仅从 Cocos 组件快照与屏幕 Label 读取结果。生成的证据在新目录保存；不把工程根、`result.json` 或 Creator 日志当作网页公开。

```bash
WEB=/mnt/d/YXBuilds/本次构建目录/build/web-mobile  # 替换为实测输出路径
python3 -IB scripts/yx/cocos-echo-smoke.py --web "$WEB" --out "$(mktemp -d)/browser"
```

[Windows 原生构建入口](../../tools/yx/cocos/build-web-mobile.cjs) · [浏览器验收驱动](../../scripts/yx/cocos-echo-smoke.py)。当前开发机的 [43122 Cocos 构建试玩](http://127.0.0.1:43122/)只服务已验收的静态构建；[43121](http://127.0.0.1:43121/) 是原单文件 Web 样板，二者不是同一个包。新机器克隆仓库不会自动开启 43122；可在 WSL 执行 `python3 -I -m http.server 43122 --bind 127.0.0.1 --directory "$WEB"`，只提供已核实的静态产物，不要提供整个上级目录。

**首版实测（单站）：** 原生 Windows 构建和全新 Git 源码副本构建都通过，随后分别在 Chrome 390×844 触摸视口完成 9 项检查。查看[回执与构建指纹](evidence/cocos-echo-gates/acceptance.json)和[实际结算截图](evidence/cocos-echo-gates/won.png)。

**当前三站版：** 中文 390×844、英文 360×640 各通过 25 项检查，含失败/重开、关卡解锁、刷新恢复、取消触摸和模拟浏览器前后台。Chrome 对 Creator 3.8.8 在不可取消 `touchcancel` 上调用 `preventDefault` 有一条已知提示，保留在结果中，未忽略其他控制台错误。没有实测抖音真机前后台。见[完整记录](evidence/cocos-three-stations/acceptance.json)。

配套图形 IDE 和小游戏 `tmg` 也安装在 Windows，WSL 不再重复安装。详见[抖音小游戏 Windows 工具安装记录](douyin-tools-windows.zh-CN.md)。

## 账号与交付边界

- **没有抖音小游戏 AppID 也可做：** 创建场景、编辑玩法、构建 Web Mobile、测试真实浏览器触摸、保存脱敏构建结果。
- **需要你亲自处理：** 若 Creator 要求登录或同意协议，在 Windows 的 Cocos 官方窗口操作。这是 Cocos 开发者账号，不是抖音账号。不要把密码、二维码、验证码、Cookie 或电子证件传入工作台、Git 或聊天。
- **进入抖音前：** 由项目方先在[抖音开放平台创建小游戏](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/improve-information)，确认真实 AppID 和开发权限。之后按[抖音打包步骤](douyin.zh-CN.md)导出，按[发布流程和项目方材料清单](douyin-release.zh-CN.md)分别验收官方工具、真机、广告和审核。本地构建不包含账号创建、体验版上传或提审授权。

参考：[Cocos Creator 官方下载](https://www.cocos.com/creator-download) · [Creator 3.8 安装指南](https://docs.cocos.com/creator/3.8/manual/zh/getting-started/install/)。
