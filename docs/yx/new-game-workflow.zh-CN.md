# 从 main 开始开发下一款游戏

本文写给在这台 Windows + WSL2 开发机上接手的新会话，也可用于新机器复建。**main 是工具与开发环境基线，不是某款游戏的发布分支。** 主分支保留工作台、通用模板、构建器和验收工具，不携带独立游戏的源码、玩法专用测试或可玩导出。每款游戏放到自己的 `feat/<slug>` 分支。

## 1. 先确认自己在哪，别覆盖别的游戏

```bash
pwd
git status -sb
git worktree list
git branch --show-current
```

已有游戏保留在原分支：`feat/cloud-haul`（当前冻结提交 `7c7ec20b`）、`feat/magnet-yard`（`e60e9223`）。历史 Cocos《回声闸门》和生成证据保留在 `feat/private-game-platform`（`62e7a08a`）。**不要将整个游戏分支合并回 main**；通用工具的改动单独整理回主分支。旧分支可以保留历史源码，本文说的“干净”指 main 当前检出的文件，不重写历史。

在任意一个干净工作树中，从**本地 main**创建独立工作树（示例名必须换成新名字）：

```bash
slug=my-new-game
NEW="$(dirname "$PWD")/yx-$slug"
test ! -e "$NEW" || { printf '目标目录已存在，请换名字\n'; exit 1; }
git worktree add -b "feat/$slug" "$NEW" main
# 此后在新工作树工作，不切换其他正在使用的目录。
```

main 的整理先在本地完成，**未推送就不代表 origin/main 已更新**。需要从远端创建时，先在获准推送并完成远端核验后再 `git fetch origin`、从 `origin/main` 建分支。`git commit` 不等于 `git push`。

## 2. 当前机器的实际工具（2026-12-03 核验）

| 位置                   | 已验证入口                                                | 用途 / 注意                                                            |
| ---------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------- |
| WSL Git 基线工作树     | `/home/lan/projects/yx-game-dev-base`                     | main；新游戏建议建相邻的独立 worktree                                  |
| Windows Creator        | `D:\CocosEditors\Creator-3.8.8\CocosCreator.exe`          | **3.8.8**，不是 Dashboard；只打开本机盘符工程                          |
| Windows Node           | `C:\Program Files\nodejs\node.exe`                        | 实测 **v24.21.0**；运行 Windows 构建器                                 |
| Windows 工程 / 导出    | `D:\YXGames\<独立目录>` / `D:\YXBuilds\<本次目录>`        | 都要新建目录，不覆盖之前的工作副本或输出                               |
| WSL Python             | `/usr/bin/python3`                                        | 3.10.12；标准库脚本 / 本地静态服务                                     |
| 已有 Playwright Python | `/home/lan/projects/bhsp/.venv/bin/python`                | Playwright **1.63.0**；借用解释器，不修改该项目或其依赖                |
| WSL Chrome             | `/usr/bin/google-chrome`                                  | 155.0.8059.39；全新无凭据 context、触屏模拟，不关闭 sandbox            |
| Docker / Compose       | `docker` / `docker compose`                               | 29.1.3 / 2.40.3；WSL 宿主当前**没有 node 或 bun 命令**                 |
| 无网络规则测试         | `node:22.19.0-bookworm-slim` 镜像                         | 本机已有；仅把新游戏目录只读挂入临时容器                               |
| 已运行工作台           | `yx-daemon-1` / `yx-gateway-1`，`http://127.0.0.1:43120/` | 现有项目数据在 `yx_data`，认证在 `yx_access`；不重建或清卷来开始新游戏 |
| Windows 抖音 IDE       | `D:\DouyinDevTools\抖音开发者工具.exe`                    | 安装记录 4.5.7；使用前核对当前版本、项目身份与权限                     |

这些是本机线索，不是新机器的强制路径。只读检查：

```bash
python3 --version
docker --version
docker compose version
docker ps --format '{{.Names}} {{.Ports}}'
command -v google-chrome
ss -ltn
powershell.exe -NoProfile -NonInteractive -Command 'Set-Location $env:SystemRoot; & node.exe --version; (Get-Item "D:\CocosEditors\Creator-3.8.8\CocosCreator.exe").VersionInfo.ProductVersion'
```

当前 43120–43126、43128、43130 等端口已有工作台或历史试玩，**每次先查空闲端口**，不要停别人的服务。更多 Windows / WSL 分工见 [环境说明](windows-wsl.zh-CN.md)。

## 3. 调用方式：直接开发，或使用现有工作台

### 推荐：在新分支直接开发 Cocos

1. 先确定一款原创游戏的小范围玩法和赢 / 输 / 重开标准。
2. 在分支里建立 `games/<slug>/`，让 Creator 3.8.8 创建独立工程、Canvas 与 `assets/Main.scene`；项目 UUID、场景 UUID 和新资产 `.meta` 都独立生成。不要复制另一款游戏后只改名。
3. 原生组件负责 Graphics/Label、触控、音频与前后台；把规则尽量放进不依赖 `cc` 的纯 TypeScript 模块，供 Node 测试。
4. 根包锁和工作台依赖不是每款 Cocos 游戏的前置条件。不要为跑纯规则测试去安装整套工作台。
5. 可借用 `tools/yx/cocos/adapters/SidebarVisit.ts` 的通用侧边栏逻辑；将副本带进自己的 `assets/` 并生成新 `.meta`。不要引用另一工作树的源码路径来“复用”。

### 可选：调用已运行的工作台生成 Web 工程

浏览器进入 43120，经操作者登录后，在工作台中选公开需求和已配置的模型。**模型调用会计费**，只有本次获授权才执行；不要为环境检查发生成请求。

生产工作流 CLI、鉴权和 SSE/导出核验见 [生成流程](generation.zh-CN.md)。`models` 只列工作台可见模型；`generate` 需要显式授权参数，**开发新游戏必须主动传 `--prompt-file`**。兼容旧队列/协议测试的 CLI 默认需求文本仍是 Echo Gates，它只是回归夹具，不会自动替你换成新游戏。命令中的 prompt 会保存并发送给提供方，不得含密钥或私人配置。模型 ID 从当前工作台读取，不照抄旧验收的模型名称。

工作台生成的 Web 项目不是原生 Cocos 工程；不能把 HTML/ZIP 直接作为 Creator 或抖音包。Docker 的 Daemon 端口不向宿主开放，走网关 `/api`，不能为了方便关闭鉴权或开放内网。

## 4. WSL 源码 → Windows 新工作副本 → 真构建

先关闭要构建的那个工程，不关闭其他 Creator 工程。首次只复制到不存在的 Windows 目录，复制 `assets/`（含 `.meta`）、`settings/`、`package.json` 和 `tsconfig.json`，不复制缓存：

```bash
# 从新游戏 worktree 根目录运行；把 slug/目录名换成实际值。
SRC="$PWD/games/my-new-game"
WIN=/mnt/d/YXGames/MyNewGame-001
export SRC WIN
python3 - <<'PY'
import os, shutil
from pathlib import Path
src, dst = Path(os.environ['SRC']), Path(os.environ['WIN'])
required = ('assets', 'settings', 'package.json', 'tsconfig.json')
for name in required:
    if not (src / name).exists():
        raise SystemExit(f'缺少工程文件: {name}')
dst.mkdir()  # 已有目录则失败，不覆盖
for name in required:
    p = src / name
    (shutil.copytree if p.is_dir() else shutil.copy2)(p, dst / name)
PY
```

Windows 构建脚本可由 WSL 只读共享路径调用，**脚本本身不必复制进游戏**。以下从任意 WSL worktree 根执行，`$out` 必须尚不存在，父目录先由操作者准备：

```bash
export YX_BUILD_SCRIPT="$(wslpath -w "$PWD/tools/yx/cocos/build-web-mobile.cjs")"
# 把脚本路径通过 Windows 环境透传；值不是秘密。
export WSLENV="${WSLENV:+$WSLENV:}YX_BUILD_SCRIPT"
powershell.exe -NoProfile -NonInteractive -Command '
  Set-Location $env:SystemRoot
  & node.exe $env:YX_BUILD_SCRIPT --project "D:\YXGames\MyNewGame-001" --creator "D:\CocosEditors\Creator-3.8.8\CocosCreator.exe" --out "D:\YXBuilds\my-new-game-web-001"
  exit $LASTEXITCODE
'
```

也可在 Windows PowerShell 中按 [环境说明](windows-wsl.zh-CN.md)使用本机仓库路径。**`result.json` 必须为 `passed`，且 Creator 的真实退出码为 `36`。** 文件存在、日志出现 done、进程返回 0 都不是足够证据。不同尝试保留各自目录，不修改导出文件掩盖源码问题。

Creator 新生成的 `.meta` 要先看内容再回写对应游戏分支；`library/ temp/ local/ profiles/ build/` 永远不提交。改 Windows 场景后先比对，再同步有意变化，不用 `rsync --delete` 或双向镜像覆盖。

## 5. 测试分三层，缺一层就如实记未测

### A. 纯规则：无网络 Node 容器

```bash
GAME="$PWD/games/my-new-game"
docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=bind,src=$GAME,dst=/game,readonly" -w /game \
  node:22.19.0-bookworm-slim node --test test/rules.test.mjs
```

Node 22.19 能运行可剥离类型的 TS，但不能替你执行 Cocos；测试不要 import `cc`。带 TypeScript parameter properties 等语法时需先编译，不要把工具链错误误判为玩法错误。物理、赢输、资源扣除、重复输入、暂停、重开与存档迁移都要有可重复断言。

### B. Creator 类型与真实导出

本机已有 Daemon 镜像含 TypeScript，可用**新只读容器**借编译器，不在生产 Daemon 内装包或跑游戏：

```bash
IMG=$(docker inspect yx-daemon-1 --format '{{.Image}}')
GAME="$PWD/games/my-new-game/assets"
ENGINE=/mnt/d/CocosEditors/Creator-3.8.8/resources/resources/3d/engine/bin/.declarations
ENV_DTS=/mnt/d/YXGames/MyNewGame-001/temp/declarations/cc.env.d.ts
# ENV_DTS 是该工程经 Creator 导入生成的；缺失时先导入工程，不手编造声明。
docker run --rm --network none --read-only \
  --mount "type=bind,src=$GAME,dst=/game,readonly" \
  --mount "type=bind,src=$ENGINE,dst=/engine,readonly" \
  --mount "type=bind,src=$ENV_DTS,dst=/cc.env.d.ts,readonly" \
  --entrypoint node "$IMG" /opt/yx/node_modules/typescript/bin/tsc \
  --noEmit --strict --experimentalDecorators --skipLibCheck --target ES2017 \
  --module ESNext --moduleResolution node --types /engine/cc.d.ts \
  /cc.env.d.ts /game/MyNewGame.ts
```

不存在该镜像时，在独立开发环境安装仓库锁定依赖，或用 Creator 自身类型工具；不要把这一条本机捷径当作所有机器都有。

### C. 真浏览器：独立静态 origin + 触控

只服务构建完成的 `build/web-mobile`，不要服务游戏源码、构建日志父目录或仓库根。前台命令会一直运行，另开终端测：

```bash
WEB=/mnt/d/YXBuilds/my-new-game-web-001/build/web-mobile
python3 -I -m http.server 43140 --bind 127.0.0.1 --directory "$WEB"
```

测试用 Python 解释器显式选择，不用系统 Python 碰运气：

```bash
PY=/home/lan/projects/bhsp/.venv/bin/python
"$PY" -c 'import playwright; print("Playwright import OK")'
export CHROME_BIN=/usr/bin/google-chrome
export FONTCONFIG_FILE="$PWD/tools/yx/playtest/wsl-windows-fonts.conf"
"$PY" scripts/yx/cocos-touch-smoke.py --port 43140 --component MyNewGame \
  --case games/my-new-game/test/touch-case.json --out /tmp/my-new-game-touch-001
```

`cocos-touch-smoke.py` 是通用触控驱动，不包含任何游戏逻辑。组件需挂在 Canvas 并提供只读 `getSnapshot()`；玩法用例由新游戏分支编写。测试只发 touch、等状态、截图、刷新，不能调用加分/通关函数。见脚本 `--help`。最小用例格式：

```json
{
  "steps": [
    { "wait": "s.phase === 'ready'" },
    { "shot": "home" },
    { "tap": [185, 755] },
    { "wait": "s.phase === 'playing'" },
    { "shot": "playing" }
  ]
}
```

坐标和字段只是契约示例，必须按实际游戏改；跑到 playing 不等于通关。至少另做失败、成功、暂停、重开、刷新存档用例。无尽等时机玩法需要专用驱动时，放新分支的 `scripts/yx/<slug>-smoke.py`；不要把旧游戏的预判公式当通用测试。

字体配置借用 Windows 字体目录，仅供本机截图，不把 Windows 字体打包进游戏。新 Linux 机器应安装授权合适的中文字体；截图必须实际看一遍，方框字、白屏、遮挡都不能算通过。

## 6. 抖音适配与提交边界

**除非用户明确只做 Web，新游戏默认要完成抖音代码适配，而不是等用户再次提醒。** 这不是自动发布授权。

- 默认交付：平台本机存档及首次空值处理、存档迁移与失败回退、安全区与胶囊避让、触摸取消/重复点按、音频、前后台暂停、自愿且经过能力检查的侧边栏入口；运行离线适配测试和真实 Web 触控回归。
- **默认本地测试身份：**项目方在 2026-12-03 将 [config/douyin-local-test.json](../../config/douyin-local-test.json) 中的 AppID 指定为持续使用的专用测试 ID，并明确允许将这个标识符提交 Git。以后新游戏的本地构建和官方模拟器可直接使用它，无需再借用其他游戏的生产 ID。该清单不包含 AppSecret、账号、Cookie 或凭据，也不是自动执行或强制权限拦截器。
- 默认验证顺序：使用测试 ID 创建独立构建配置 → Creator 抖音导出 → 核验真实退出码 36 → 检查包结构、平台、入口、身份与本地资源 → 官方工具本地模拟器。真实权限不足或模拟器异常则如实记阻塞，不得宣称 Web 等于抖音验收。
- 每次测试仍使用独立源工程、全新输出目录，完整构建配置和日志放 Git 外，不改旧游戏。共享 ID 可能共享本机存储/缓存；各游戏必须使用独立存档键，不可清掉其他游戏的数据凑通过。多窗口时同时核对项目路径、窗口 ID 和运行时会话，避免操作到其他项目。
- 模拟器测试先协调当前占用，按[窗口隔离、可见性排障与证据链](douyin-tools-windows.zh-CN.md#四官方本地模拟器窗口隔离与证据链)操作。截图超时先诊断，不盲点；`cc` 全局不可见不能单独判定游戏失败；恢复窗口后从新首帧重新建立证据。基础流程、全模式和真机分开记录，具体截图与回执只放游戏分支。
- **正式发布另用游戏自己的 AppID。** 本地测试通过不代表已取得生产身份或上传授权。其他未列为专用测试的 AppID 仍须另行获准；真机所需上传/预览也另行授权。
- `tmg preview` 会把包传到平台，不是纯本地测试；上传开发版、提审和公开发布是不同授权。
- 提交前检查 `git diff --check`、本次新增文件、文档链接及凭据。游戏资产 `.meta` 要提交；账号配置、秘密、缓存和整个导出目录不要提交。
- `git commit` 与 `git push` 分开。主分支只接通用工具/文档，不接整款游戏或其回放。

详细步骤：[抖音构建](douyin.zh-CN.md) · [Windows IDE](douyin-tools-windows.zh-CN.md) · [发布清单](douyin-release.zh-CN.md)。

## 7. 给下一次开发会话的交接话术

> 先读 `docs/yx/new-game-workflow.zh-CN.md` 和 `AGENTS.md`。从本地 main 建独立 `feat/<新游戏名>` worktree，不动其他游戏目录或已运行服务。先给原创玩法和验收标准，再创建独立 Creator 3.8.8 工程。WSL 写源码和测试，Windows 真构建，独立回环端口用 Chrome 触控完整试玩。默认完成抖音代码适配和离线测试；读取 `config/douyin-local-test.json` 的专用测试 ID，继续实际构建、静态检查和官方本地模拟器。完整构建配置仍在 Git 外，不修改旧游戏，不清理其他游戏的共享测试存档；正式发布另用游戏自己的 AppID。交付源码、构建说明、通过/失败/未测记录和可玩的本机链接。条件不足不假造抖音验收，不自动远程预览、上传、提审或发布；提交和推送各按本次授权执行。
