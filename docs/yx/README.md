# YX 工作台：运行入口与验收记录

YX 在 OhMyGame 上增加单用户 Linux 工作台、离线 2D 模板、生成与试玩验收工具。已验证从空工程生成一款游戏并独立运行。平台接口、双实例隔离和本地任务工具另行验收，不把 Web 的结果算作真机通过。

| 想做什么 | 入口 |
| --- | --- |
| Windows 和 WSL 分别运行什么？ | **Windows 负责编辑和构建游戏，WSL 继续运行 AI 工作台。** [开发分工、工程目录与账号边界](windows-wsl.zh-CN.md) |
| 启动 Linux 工作台，检查端口、密码与持久卷 | [Compose 操作说明](compose.zh-CN.md) |
| 玩原创「折光邮局」，从同一模板创建两个独立工程 | [模板及 Chrome 试玩](template.zh-CN.md) |
| 搜索 Steam 热门作品并整理成原创设计素材 | [热门游戏灵感库](http://127.0.0.1:43120/#/inspiration) · [素材卡使用说明](inspiration.zh-CN.md) |
| 玩四班三档的《磁暴回收站：守住熔炉》 | [四班排班表](http://127.0.0.1:43126/) · [旧版对照](http://127.0.0.1:43125/) · [首版吸料对照](http://127.0.0.1:43124/) · [玩法与 Creator 工程](../../games/magnet-yard/) · [班次实测](evidence/magnet-yard/roster/acceptance.json) |
| 使用自己的自定义提供方，验证游戏与用量 | [配置、试玩、成本](acceptance.zh-CN.md) |
| 在本机直接试玩此次 Astra 生成的《回声闸门》 | [打开独立试玩入口](http://127.0.0.1:43121/)（先启动 [showcase 服务](compose.zh-CN.md#单独试玩已验收的回声闸门)） |
| 从新工程发起真实生成，追踪同一个会话、导出和有限修复 | [生成工作流](generation.zh-CN.md) |
| 打开原生 Cocos 样板 / 真实 Windows Web 构建 | [工程](../../games/echo-gates-cocos/) · [本机 Cocos 试玩](http://127.0.0.1:43122/) · [Windows 复建](windows-wsl.zh-CN.md) |
| 在 Windows 安装抖音开发者工具 / 小游戏 CLI | [安装、验签、验证与卸载](douyin-tools-windows.zh-CN.md) |
| 取得真实小游戏 AppID 后，验证抖音导出 | [构建入口、模拟器与真机的区别](douyin.zh-CN.md) |
| 比较提示词版本 / 查看生成任务指标 | [提示词 A/B](prompt-eval.zh-CN.md) · [运营指标](operations.zh-CN.md)。模型由上游计费，不是本期交付项。 |
| 运维隔离实例 / 单项排队 / 有限额的小批量 | [实例](instances.zh-CN.md) · [队列](queue.zh-CN.md) · [逐作业沙箱](sandbox.zh-CN.md) · [批次](batch.zh-CN.md) |
| 游戏侧存储、音频与激励视频 | [平台 SDK](platform-sdk.zh-CN.md) · [激励视频](rewarded-video.zh-CN.md) |
| 选择可复用的开源组件，查看许可证与接入代价 | [GitHub 调研与复用决策](open-source-reuse.zh-CN.md) |
| 准备抖音小游戏首次发布、安排材料和交接人 | [发布流程与项目方材料清单](douyin-release.zh-CN.md) |
| 查看原 20 项及当前范围（19 项）、依赖和未完成项目 | [开发清单](roadmap.zh-CN.md) · [源码审查](architecture.zh-CN.md) |

## 2026-12-01 验收记录

| 验证对象 | 实际观察 |
| --- | --- |
| Linux 工作台 | 在 WSL2 Linux 的 Docker Compose 上实际构建并启动。浏览器经回环网关登录，能进入编辑页、创建空白项目。空卷验收还验证了实时 SSE、重建容器后按原 ID 读回工程、文件和设置；没有发过消息的草稿会话未保留。Daemon 不向宿主发布端口。通过网关创建了一个离线模板工程，导出的文件与下述试玩包哈希一致。 |
| 自定义模型 | 复用现有配置与单个 `/v1`，同一提供方保留 `gpt-6.2-sol`，本轮 P0 会话显式选择 `gpt-6.2-astra`。直连流式请求返回期望的工具和参数；工作台注册、显式会话模型选择及默认模型的读回均通过。Git 和验收报告未收录密钥、内部地址或账单；本机凭据按工作台原有方式存储。 |
| 从空项目生成：Astra | **通过。** 无模板。66.123 秒，工具调用 1 次成功、0 次失败、正常终态，Web ZIP 和可编辑工程 ZIP 都已导出。真实 Daemon 预览（临时纯游戏回环转发）和独立静态导出各通过 15 步 Chrome 触摸测试，均不是编辑器 iframe。见[需求](evidence/echo-gates-astra/brief.txt)、[可玩 HTML](evidence/echo-gates-astra/web/index.html)、[截图](evidence/echo-gates-astra/preview.png)及[脱敏计数、哈希和实测环境](evidence/echo-gates-astra/acceptance.json)。 |
| 热门游戏灵感库 | 生产工作台通过 Steam 官方接口读取 2026-11-30 榜单，前 8 名均有公开名称。本地搜索、空结果、收藏设计卡、复制原创简述 / Markdown、刷新后读回经真实 Chrome 验证。该功能不发送模型请求。见[使用说明与卡片示例](inspiration.zh-CN.md)。 |
| 之前的 Sol 对照记录 | **当时未通过，保留首个失败。** 真实 Daemon 接受原创 Echo Gates 需求，实际执行 12 个成功工具调用、1 个失败工具调用，随后提供方返回 `Concurrency limit exceeded for user`。工作流记录 `agent.error`，没有将它误判成成功；独立请求 Web 导出返回 `409`（尚无构建脚本或 `index.html`）。有限后续尝试仍受限，未自动持续重试、未换模型。该项目会话快照记录输入 46,445、输出 563、缓存读 37,632、缓存写 0；这些数值是宿主报告的 token，不代表货币金额。本记录与上行使用不同模型，不能据此归因提示词效果。 |
| 离线模板与导出试玩 | 独立 Daemon 的 Play 和导出包在 Chrome 155 均通过 14 项输入/计分/重开等检查。两个 Remix 互不影响。四文件 Web ZIP 的 SHA-256 为 `2a83a15ff1997768e6830aa43bffdcd00eec7d87088cdd0d87a991788b55ccfc`。这是已知模板的真实产物，**不是**上述 AI 会话的产物；Compose 不把动态游戏页嵌入编辑器同源。 |
| 逐作业沙箱 / 有限额批次 | 真实 Docker 和 Daemon：离线替身并发 2，一个任务在第 1 次请求后因额度耗尽失败，另一个用 2 次请求导出；复跑原计划没有再启动任务。另以真实 `gpt-6.2-astra` 串行跑两项：Sunlet 用 2 次请求导出，Chrome 的 9 步触摸用例通过；Tide Chimes 本地失败，准入请求为 0、没有导出、没有重发。两项均确认清理。见[批次收据与环境](evidence/isolated-batch/acceptance.json)、[Sunlet 原样导出 HTML](evidence/isolated-batch/sunlet/index.html)。这不是实际金额对账。 |
| Cocos 三站版（当前 43122） | Windows Creator 3.8.8 构建 `web-mobile` 返回 `36`，中文 390×844 与英文 360×640 各通过 25 项触摸/恢复检查；点击取消时已记录引擎的非致命控制台提示。Web 不显示抖音侧边栏入口；抖音回访仍须真机。见[三站版证据](evidence/cocos-three-stations/acceptance.json)和[中文结算截图](evidence/cocos-three-stations/zh-complete.png)。 |
| Cocos 首版（历史基线） | Windows 真实 Creator 3.8.8 构建 Web Mobile；从仅含 Git 源码的全新工程目录再次构建，两次均返回 `36`，两份产物各通过 Chrome 9 项触摸验收。见[脱敏回执](evidence/cocos-echo-gates/acceptance.json)和[胜利画面](evidence/cocos-echo-gates/won.png)。抖音目标 CLI 与广告契约仍仅有 fixture 证据；未创建小游戏、未使用真实 AppID，未进行抖音模拟器、真机、上传或提审。 |

[查看独立导出版本的手机视口结算截图（7/10）](foldpost-chrome.png)。

构建检查已运行 `build:host`、`build:renderer`、`changelog:check`、`typecheck` 和 `lint`；提供方、访问控制、用量、预览代理/静态资源及归档六组上游回归共 108 项通过，示例/桌面资源两组共 23 项通过。不是上游全部测试套件或桌面发行验收。生成流程的模拟测试、平台 fixture、真实模型测试与真实浏览器试玩分别记录，不能互相替代。

在临时、无模型凭据的 HOME 中，本轮全量 Vitest 首次发现 Git 2.34 查看变更时更新索引的两处失败。修正兼容性后重新运行：**6,203 通过，48 跳过，0 失败**（共 6,251 项）。跳过项不是通过或真机验收。
