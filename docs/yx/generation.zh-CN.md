# 用生产 Daemon 生成并验收一款 Web 游戏

[工作流 CLI](../../tools/yx/workflow/workflow.py)是工作台协议的薄客户端，不实现 Agent，不调用提供方 SDK。默认从**新的、手工命名的空白 Web 工程**生成原创单指游戏《回声闸门》。一次 `generate` 只提交一个 normal turn；会话确认了指定的提供方和模型、该 turn 收到成功终态并至少有一次成功工具调用，才导出。**退出 0 表示导出完成，不表示浏览器试玩或账单验收通过。**

> main 只保留默认需求文本与测试断言作为协议夹具，不含可玩 Echo Gates。开发新游戏务必传自己的 `--prompt-file`、`--name` 与 `--case`，不要把默认示例当作新游戏创意。完整 Cocos 路线见[开发手册](new-game-workflow.zh-CN.md)。

## 1. 先选证据等级

| 操作 | 能证明 | 不能证明 |
| --- | --- | --- |
| Python 模拟回归 | CLI 拼出的 HTTP/SSE、错误与超时处理、文件与修复上限 | 真实 Daemon、模型、账单、游戏可玩 |
| `generate` 对真实 Daemon | 指定模型的会话已受理；收到本 turn 终态和宿主工具完成事件；取得并校验两种 ZIP | 每次工具调用都成功、模型服务商计费、屏幕可见或输入有响应 |
| `browser` 对本次导出 + 预先定义的玩法用例 | 该导出在独立静态源的浏览器行为是否符合断言 | 编辑器内预览、手感、美术、设备性能、抖音真机 |
| 人打开本次项目/导出，`review` 记录实际结果 | 人工观察及其目标；可保留未测项和首个失败 | 不能用静态重放代签工作台预览，或用样板试玩代签生成 |

**仅模拟，不使用私有配置/额度**（Linux、Python 3.9+，从仓库根目录运行）：

```bash
python3 -B -m unittest discover -s tools/yx/workflow -p 'test_*.py' -v
```

测试只绑定临时数字回环端口；子进程只拿合成认证信息。覆盖成功/恢复过的工具失败、错项目/会话/turn、`agent.error` 后的伪成功、取消、无工具、游标过期、断流、持续心跳直到超时、模型回读不符、工作台/Daemon 鉴权分流、恶意 ZIP 路径、导出被改、首个失败和两轮修复封顶。测试内的 `--simulation` 只接受带 `X-YX-Simulation: 1` 的模拟服务（在创建工程前检查 `/models`）；不要把真实验收标为模拟。

## 2. 真实模型：配置一次，显式提交

1. 启动**可信、单用户**工作台。模型工具和 `/build` 可以运行工程中的程序。用新工程、隔离数据卷、有限额的凭据；不要挂入无关数据，确认回环端口属于自己的进程。不要用工作流去探测公网、provider 地址或别人提供的服务。
2. **设置 → Providers → Custom（自定义提供方）**：填服务实际 Base URL（若要求 `/v1`，只留一个，不填 `/chat/completions`）；授权令牌仅进运行环境/宿主设置。选择服务支持的语言协议，如 OpenAI Chat Completions；启用并显示一个支持流式工具调用的语言模型，例如 `gpt-6.2-astra`。连接列表不可用时可手填。或按[已有环境配置入口](acceptance.zh-CN.md#配置模型)由有权操作的人注册。CLI 不读取任何模型密钥，也不改全局默认模型。显示名不等于 provider ID。
3. 工作台反代与模型 Base URL **不是同一个地址**。直连生产 Daemon 默认 `http://127.0.0.1:43110`，无 `/api`；[Compose](../../compose.yaml)只发工作台回环端口，走 `/api`。CLI 仅接受数字回环 IP，不使用系统代理、不跟随跳转。

```bash
WF=tools/yx/workflow/workflow.py
BASE="http://127.0.0.1:${YX_PORT:-43120}/api"  # Compose；直连则改成 daemon 根地址
# 仅 Compose：由操作人通过可信方式取得独立工作台密码。Bash 隐式输入，不写命令行或证据。
read -rsp '工作台密码: ' YX_WORKBENCH_PASSWORD; printf '\n'; export YX_WORKBENCH_PASSWORD
python3 -B "$WF" models --base "$BASE"
# 从列表中取实际 ID（不是显示名称）；若直连需要 Bearer，可在各联网命令加 --token-env OHMYGAME_DAEMON_TOKEN。
PROVIDER='custom-替换为实际ID'
RUN="$(mktemp -d)/echo"  # 必须为尚不存在的目录，不覆盖旧结果
```

`models` 只向 Daemon 的 `/models` 取可见文本模型 ID，不提交推理；宿主自身可能刷新目录。`/api` 专用 Basic 用户名为 `yx`，密码来自 `YX_WORKBENCH_PASSWORD`；直连根地址不读取这个密码，只有显式 `--token-env` 才读 Daemon Bearer。**不要把模型 key 当成上述两种密码。**

以下命令由愿意承担费用的操作者执行。`--allow-model-call` 不是沙箱或金额上限：宿主一次 turn 内可能多次请求模型和工具。除 CLI 外不要同时操作这个项目。若已核对实际镜像所用源码，追加 `--daemon-revision <Git提交>`；不确定就留空，勿拿客户端 HEAD 冒充运行镜像版本。

```bash
python3 -B "$WF" generate --base "$BASE" --provider "$PROVIDER" --model gpt-6.2-astra \
  --out "$RUN" --timeout 600 --allow-model-call
```

默认[需求文件](../../tools/yx/workflow/echo-gates.txt)：三个门 `#gate-mid → #gate-left → #gate-right` 依次点中后分数 `0 → 1 → 2 → 3`、状态 `playing → won`；错门 `lost`，`#restart` 归零重开。`--prompt-file 公共需求.txt` 可替换需求（UTF-8 ≤64 KiB；只给可保存、可发送给模型的内容）。默认 `--variant v1` 在普通指令末尾追加工程与验证约束，没有替换系统提示词，也不修改全局指令。

要从模板起步，在 `generate` 上另加 `--example-id yx-foldpost-v1 --prompt-file /path/to/foldpost-change.txt --name 'Foldpost variation'`，使用与[折光邮局模板](template.zh-CN.md)相符的**增量**需求和新玩法断言；不要对它跑回声闸门用例。Daemon 用自己的 `exampleId`/Remix 拷贝新工作区，不污染源模板；外部示例首次可能联网。记录所用模板版本/部署提交，比较具体变更，不能把打开原模板算作模型生成成功。

## 3. 线上协议与产物契约

路由依据：[生产项目/对话/构建路由](../../src/daemon/app.ts)、[渲染器客户端](../../src/renderer/api.ts)、[事件契约](../../src/shared/contracts.ts)、[事件回放缓冲](../../src/shared/events.ts)、[Web 构建](../../src/daemon/publish/archive.ts)、[可编辑工程归档](../../src/daemon/project-archive.ts)。下列路径相对于 **Daemon 根地址**：

| 阶段 | 请求及成功条件 |
| --- | --- |
| 选择模型、新建项目 | `GET /models` 同时匹配 `models[].provider` 与 `id`；`POST /projects` 发送 `name`、`type: web-game`、可选 `exampleId`，只收 `201`。不传已有 workspacePath。 |
| 建立独立会话 | `POST /projects/P/conversations` 发送 `{"model":{"provider":"custom-…","id":"gpt-6.2-astra"}}`，应返回 `201` 和 `id`；之后 `GET /projects/P/conversations/C`，核对 `settings.model`、空闲状态、待处理队列，保存 `cursor`、`eventEpoch` 和工作区版本。模型不是 `/turns` 参数。 |
| 发送、等本轮结束 | `POST /projects/P/conversations/C/turns` 发送 `prompt`、`mode:normal`；`202` 带 `turnId`，不是成功。`GET /projects/P/events?cursor=…&epoch=…` 从**发送前**的位置重放并订阅；核对 SSE `id/event/data` 及 JSON 中的项目、会话、turn ID。只认本轮 `agent.completed`；`agent.error`、`agent.cancelled`、移除、断流/过期均不进入导出。`item.completed` 中的 dynamic/mcp 工具按 status 分开计数，不保存工具参数/输出。 |
| 导出 | `POST /projects/P/build` 是可玩的 Web ZIP；有 `package.json` 时要有 `scripts.build`，在 `dist/build/out` 生成 `index.html`，否则可直接导出纯静态项目。`POST /projects/P/export` 是能重新导入的工程 ZIP，**不是**可玩包。均须 `200 application/zip`。不执行 publish。 |

一次成功的本地证据目录：

```text
run.json                   # 白名单字段、状态、各尝试、首个失败（如有）
brief.txt                  # 原始公开需求；run.json 中有 SHA-256
attempt-0/prompt.txt       # 实际发送的完整需求；各轮独立 hash
attempt-0/web.zip          # Web 构建；根 index.html 非空
attempt-0/web/             # 仅解开上面的 Web 包，专供独立服务
attempt-0/project.zip      # 可编辑工程；包含 .ohmygame/settings.json
```

`run.json` 记录 `mode`、`clientRevision`、客户端文件 hash、可选 `daemonRevisionDeclared`、模板、提示词版本、会话/turn ID、时间窗、每次终态、工具成功/失败数、错误阶段/固定分类、每个 ZIP 的字节数和 SHA-256。ZIP 校验路径、链接、CRC 和资源上限（每包 ≤64 MiB 压缩/128 MiB 解压、8192 项）；不在工程/证据根执行生成代码。只有在模型错误、构建失败等发生后才写 `firstFailure`，后续修复不覆盖它。可离线核对：

```bash
(cd "$RUN/attempt-0" && sha256sum web.zip project.zip prompt.txt)
```

证据清单不保存响应体、聊天文字、请求头、诊断 URL、原始 SSE 或任意异常字符串。`brief.txt`、`prompt.txt` 和 ZIP 是**内容产物，不是可公开的脱敏日志**：不要输入秘密，分享前检查产物。私有输出目录不要提交 Git，更不要作为静态服务器根。账单状态默认 `not-verified`；对真实提供方按时间窗、provider/模型及本地项目核对账单，另存脱敏凭证，不能把未知当零，也不能用工具次数代替请求数。见[用量验证](acceptance.zh-CN.md#按项目估算用量不臆造费用)。

## 4. 试玩、有限修复和提示词比较

**自动浏览器（不调用模型）：** 先选定与该需求匹配的用例。对默认需求，`browser` 检查静态目录与已记录的 ZIP 完全相符，再调用[独立浏览器驱动](../../tools/yx/playtest/check.mjs)；需要 Node 22.19+ 与支持 sandbox 的 Chrome（可设 `CHROME_BIN`）。只向驱动提供静态目录和受信 JSON 用例，不给工作台密码。自动结果在 `attempts[n].browser`，绑定 ZIP 和用例 hash；环境/浏览器不可用是 `inconclusive`，不是游戏失败或通过。直接单跑 Node 也可诊断，但不会改 `run.json`。

```bash
python3 -B "$WF" browser --out "$RUN" --case tools/yx/playtest/cases/echo-gates.json
```

**人工浏览器（不调用模型）：** 先在工作台用本次 `projectId` 对应工程点击 Play，检查可达性及手感；再将同一轮 `web/` 在另一个回环端口作为**唯一**静态根重放，浏览器使用无凭据的临时配置。Compose 的 Daemon 预览端口并不自动对宿主开放，网关可能禁止 iframe；如实记录工作台未通过/未测，不能为演示关掉隔离。无头 Daemon 不等于 Electron `game_use`。

```bash
python3 -I -m http.server 0 --bind 127.0.0.1 --directory "$RUN/attempt-0/web"
# 在上条命令打印的端口试玩；在另一终端使用同一 RUN/WF，检查后才填真实结果：
DIGEST=$(sha256sum "$RUN/attempt-0/web.zip" | cut -d' ' -f1)
python3 -B "$WF" review --out "$RUN" --web-sha256 "$DIGEST" --target static \
  --first-frame not-tested --input not-tested --score-outcome not-tested \
  --restart not-tested --console-clean not-tested
```

分别用 `--target workbench` / `static`，对**实际观察**的项填 `pass` 或 `fail`，未观察填 `not-tested`，例如页面不可达时首帧 `fail`、其余 `not-tested`。每次尝试每个目标只接收一份人工记录，避免后一次掩盖失败；所有项通过退出 0、失败 1、未测完 2。截图可另存私有位置（先排除密钥、地址栏账号等）。

**每次修复都要单独授权**，不后台轮询或自动连续发 prompt。已记录的玩法失败、已知缺少构建入口或正常终态但无成功工具，才开放同一项目/会话的一次修复。先保留首个失败，复核问题和预算，再运行：

```bash
python3 -B "$WF" repair --base "$BASE" --out "$RUN" --timeout 600 --allow-model-call
# 重新检查 attempt-1/ 的新产物，再走 browser / review；若还有可修复失败，最多再一次。
```

初次生成 + **最多两次**修复，各轮产物和 hash 分开。额度、鉴权、模型不符、忙碌/未知状态、SSE 游标过期、超时、损坏包等不盲重试。每个 HTTP 操作有墙钟超时（1–1800 秒，包括持续心跳），没有成功终态就不构建。拿到 turn ID 后失联/中断时，对该 turn 最多尝试一次 `/cancel`，额外上限 5 秒；`202` 只证明请求被受理。提交后未拿到 turn ID 或 Ctrl-C/杀进程时，服务端**可能仍在运行或扣费**；按已保存 ID 到工作台确认实际状态再人工处理，不要重跑同一 `generate`。三轮后仍失败转人工；不得通过换目录、删记录、放宽用例冒充同一任务通过。

**P1-08 对照而非估算：** 对同一批公开需求，固定其 `briefSha256`、模板/提交、模型、浏览器用例、环境与预算。不同**新工程**分别运行 `--variant baseline`（原始需求，也是回退入口）与 `--variant v1`（增量约束）。仅比较 `attempt-0`：首次可玩率 = 预先固定口径的试玩通过数 / 该组提交的任务数；单列未测和环境失败，不把导出成功充作通过。另列 `tools.failed` 和 `elapsedSeconds`（本次客户端从准备输入到导出/失败，不含人工等待）。保留失败、修复和账单另列，不让修复后的结果回填首次通过率。默认未运行任何付费对照，不能据模拟数据宣称提升。
