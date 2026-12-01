# OhMyGame 源码审查：YX 应复用什么，先验证什么

**建议：先跑通“浏览器工作台 → New API → 一款可独立打开的原创 2D Web 游戏”，再把一个最小 Cocos 工程导出到抖音真机。** 两次实验回答不同问题：前者验证生成链，后者验证平台工具链。不能用一次 Web 预览同时勾选两项。

审查基线：[WhiteTowerAI/ohmygame@ae465347](https://github.com/WhiteTowerAI/ohmygame/tree/ae465347b11e4c15b2e4aefdcf9113cfd4dbaf9b)，包版本 `0.0.0-beta.5.12`。在 YX 的集成提交 `ab5268c3` 中，Git 树与上游相同（`a985bea2477396f192c06bc0e161feeca86a187e`），并保留双方历史与 Apache-2.0 许可证。以下是源码及两个锁定插件发布包的静态核查；没有启动服务、调用模型、执行测试、上传小游戏或获得审核结果。阶段状态和验收标准见[20 项清单](roadmap.zh-CN.md)。

## 一次生成如何走过代码

| 环节 | 从这里读 | 能复用什么 |
| --- | --- | --- |
| 新建项目 / 套模板 | [项目工作区](../../src/daemon/projects.ts)、[示例复制与下载](../../src/daemon/examples.ts#L90-L145)、[示例目录](../../resources/examples/catalog.json) | 已有项目、工作区和 Remix 入口。仓内目录锁定外部示例仓库版本，含封面，不等于每个示例的完整源码都已离线可用。首次 Play/Remix 可能联网。 |
| 工作台 / Daemon | [Renderer API](../../src/renderer/api.ts)、[服务入口](../../src/daemon/server.ts)、[路由与服务组装](../../src/daemon/app.ts)、[共享契约](../../src/shared/) | React 工作台通过 HTTP/SSE 与 Fastify Daemon 通信；Daemon 持有工程、对话、资产和预览。Electron 的[桌面层](../../src/desktop/)负责原生窗口、进程和桌面试玩，不重写编辑器或素材画布。 |
| 发送需求 / 执行工具 | [对话路由](../../src/daemon/app.ts#L5235-L5271)、[会话工厂](../../src/daemon/app.ts#L1421-L1464)、[项目指令](../../src/daemon/agent-prompts.ts#L39-L99)、[工具选择](../../src/daemon/agent-tools.ts#L49-L71) | 输入进入 `AgentManager.prompt`，返回 `202` 仅表示受理。按选中的模型进入内置 Pi 或外部 CLI 会话；New API 供模型，工具仍由宿主执行。项目类型、启用的插件和全局指令可增量约束生成；Pi 计划模式会限制写入类工具。 |
| 项目类型 / 插件 | [清单校验](../../src/shared/plugin-manifest.ts)、[插件服务](../../src/daemon/plugin-services.ts)、[项目类型与构建钩子](../../src/daemon/project-types.ts#L311-L429)、[扩展契约](../plugins.md) | 插件可声明 Skills、工具、命令或项目类型；`web`、需插件构建的 `web-build` 与 `native` 不走同一条预览路径。先写模板或插件，再决定是否改内核。插件的权限确认不是 Agent 的系统级沙箱。 |
| 修改后预览 / 验证 | [预览](../../src/daemon/preview.ts)、[预览代理](../../src/daemon/preview-proxy.ts)、[桌面试玩驱动](../../src/desktop/playtest-driver.ts)、[预览约定](../preview-runtime.md) | Web 游戏可由静态文件或开发服务提供；桌面环境另有 `game_use`。P1 应定义玩法断言与修复上限，不把“编译通过”当作游戏可玩。 |
| 导出游戏 / 交付 | [`ArtifactBuilder`](../../src/daemon/publish/archive.ts#L306-L343)、[项目归档](../../src/daemon/project-archive.ts) | 对普通 Web 工作区，有 `package.json` 时要求 `scripts.build` 产出带 `index.html` 的 `dist`、`build` 或 `out`；纯静态游戏可直接使用入口 HTML。Web 可玩包、可继续编辑的工程归档、抖音小游戏包是三个不同产物。 |

[packages/game-sdk](../../packages/game-sdk/) 及 [packages/server](../../packages/server/) / [packages/games](../../packages/games/) 面向游戏 SDK 与联机服务，不是编辑器 Daemon，也不是抖音 Platform SDK。做离线单人样板时不需要先部署联机后端。

## P0：Linux Compose 的实现边界

1. **分清入口。** [开发配置](../../vite.config.ts)把 `127.0.0.1:43120` 的 `/api` 去前缀转给 `127.0.0.1:43110`。生产 `start` 只启动 Daemon，不提供工作台页面。首版建议一个 Compose 项目：静态入口托管 `dist/renderer` 并反代 `/api/`（SSE 禁用缓冲），Daemon 仅在内部网络监听；宿主仅在回环地址发布入口端口。不要把开发 Vite 配置照搬到两个容器中。
2. **构建与持久化。** 参考[上游 Ubuntu CI](../../.github/workflows/ci.yml)：Node `22.19.0`、Bun `1.4.5`、冻结锁文件、准备锁定插件、构建 host 和 renderer。镜像保留运行依赖、workspace 包、插件和资源，而非只复制 `dist`。用非 root 身份运行，把整个 `OHMYGAME_DATA_DIR` 放到持久卷；若另设 `PI_CODING_AGENT_DIR` 或使用自选工作区，也要持久化。同一 profile 有[排他锁](../../src/daemon/profile-ownership.ts)，不能靠共享数据卷并发起多个 Daemon。
3. **鉴权是服务端的事。** `OHMYGAME_DAEMON_TOKEN` 与 `OHMYGAME_ALLOWED_ORIGINS` 用途不同；后者不是用户认证。浏览器版不自动附 Daemon token。若启用 token，由可信反代注入，不发送到浏览器；入口限制来源和写请求，禁止公网裸露或挂宿主 Docker socket。开发态本地调试账号不能算生产登录；如启用产品账号，单独验证构建时的公开 `VITE_SUPABASE_*`。见[访问控制](../../src/daemon/access-token.ts)和[配置样例](../../.env.example)。
4. **工作台可达不等于游戏可达。** 预览与插件页面各有隔离的回环服务，端口可动态分配；[Play 地址还会校验回环主机](../../src/shared/web-game-player.ts#L45-L54)。即使浏览器和 Docker 在同一台宿主机上，容器内的 `127.0.0.1` 也不是浏览器的回环。不能仅映射两个固定端口承诺试玩。P0-03 先验收首页、工程持久化和 SSE；P0-05 单独验证游戏与资源可达、用户输入有响应。必要时先导出到独立本地静态服务完成人工验证，**记录原工作台预览是否通过**；需要远程试玩时另做隔离域、URL 校验及 WS 代理，不与带凭据的编辑器同源。无头 Daemon 没有 Electron IPC，不承诺桌面 `game_use` 自动试玩。

基线中未找到可直接启动整套工作台的 Dockerfile/Compose。建议本阶段新增部署文件和冒烟测试，不改会话编排。验收应包含：空卷冷启动、重建保留项目/会话、直接访问 Daemon 被拒、前端实时收到事件、生成游戏能从**目标浏览器**打开并交互；每项独立记录。

## P0：New API 首先是配置验证，不是重写适配器

在 **设置 → Providers → Custom** 新建提供方，填实际网关 Base URL（例如 `https://gateway.example/v1`）、专用限额令牌、网关接受的模型 ID。先选 **OpenAI Chat Completions**；若网关明确支持 Responses 再换协议。Connect 会尝试 `GET <base>/models`，列表不可用时可手填模型。最后在对话模型选择器中显式选择该提供方和模型。见[自定义提供方说明](../custom-models.md)、[模型发现](../../src/daemon/provider-model-discovery.ts#L24-L53)与[相关回归用例](../../test/custom-providers.test.ts)。

验收不止“能列模型”：手动命名一个新工程，先做一轮流式对话，再让计划模式读取一个已知工程文件并复述内容，确认工具结果来自文件且工作区未被修改；最后切换执行模式，完成一次实际游戏生成。按时间窗、令牌标识和模型核对网关请求，日志不得包含密钥。该流程不预设用户网关协议、模型授权和工具调用已经可用。

[UsageIndex](../../src/daemon/usage-stats.ts) 已能从会话统计 token、时间并按项目/模型汇总，但不是账本；[自定义模型定义](../../src/daemon/provider-model-settings.ts#L500-L510)中默认费用为零，[自动命名](../../src/daemon/project-naming.ts)还可能单独调用模型。不要把会话轮数当请求数，或把未知价格报成免费。先与网关实际扣费对账，再补价格版本、归因与预算控制。

## P1–P3：复用、修改和新增的分界线

| 决策 | 第一份可验收的改动 | 不应重复做的事 |
| --- | --- | --- |
| 生成工作流、模板、试玩（P1） | 复用示例复制、Skills、现有试玩与 Web 导出；新增一个原创单指玩法模板和独立产物测试。固定需求与种子时记录首帧、输入后状态、重开结果、错误和修复轮数。浏览器方案可另加测试驱动，不假装它是 Electron。 | 不造模板商城、Agent 框架或全新编辑器；上游宿主用例与新生成游戏的测试分开。 |
| 抖音（P2） | 优先做 Cocos Creator 单场景试验。用匹配版本 Creator 的平台导出器生成独立目录，检查 `game.json`、`project.config.json`、资源路径和 AppID，再用官方游戏开发者工具和真机验证。对照[上游抖音验收脚本说明](../plugin-beta-testing.zh-CN.md#3-抖音小游戏)。 | 不用 Phaser Web 导出冒充平台包；不先适配多引擎；不替用户上传、提交审核或发布。 |
| 广告与 SDK（P2） | 在样板游戏内封装最少的存储、生命周期与激励视频接口，先测完整观看、取消、错误和重复事件。只将确实跨模板复用的接口提升为共享包。 | 不在工作台 Daemon 实现广告回调；不把一个测试广告位当成所有游戏的生产配置。 |
| 隔离、队列、批量、运营（P3） | 首先验证两个身份彼此不能访问项目；每个执行任务有独立工作区、权限与预算。再做单机可恢复队列和小批次，用真实任务记录计算成功率与成本。 | 会话排队、插件权限和项目目录不能代替跨用户授权、进程隔离或平台任务队列。 |

**抖音插件的证据边界：** [预装清单](../../config/preinstalled-plugins.json#L42-L93)锁定 `cocos-creator` 0.1.1 和 `douyin-minigame` 0.1.2。本次下载这两个发布包并比对清单中的 SHA-256，只读取其 manifest 和 Skill，未执行。抖音包的 `contributes` 只有 `skills`；Cocos 包提供 Skill 和 `play-in-cocos` 提示词命令。它们能指导 Agent 调用既有工具，**不是**平台导出器、广告 SDK 或已验证的 Linux 无头打包服务。编辑器/导出模块是否可在目标环境自动运行，应由 P2 试验决定；若不支持，保留 Linux 工作台，独立调用一台受支持的构建机，不因此重构工作台。
