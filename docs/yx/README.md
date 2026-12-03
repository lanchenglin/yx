# YX：可复用游戏开发基线

**main 保留工作台、通用模板和工具，不包含具体生成游戏。** 下一款游戏从 main 切独立分支，先读 [新游戏开发手册](new-game-workflow.zh-CN.md)。其中记录了当前机器怎么调用 Windows Creator、WSL 工具、Docker 测试和 Chrome 触控验收。

| 想做什么                              | 入口                                                                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 从 main 建新游戏分支并完整开发、测试  | **[新游戏开发手册](new-game-workflow.zh-CN.md)**                                                                  |
| Windows / WSL 分工与新工作副本        | [环境说明](windows-wsl.zh-CN.md)                                                                                  |
| 启动工作台、检查端口、凭据与数据卷    | [Compose](compose.zh-CN.md)                                                                                       |
| 使用自带离线模板并验证 Remix 隔离     | [模板](template.zh-CN.md)                                                                                         |
| 查 Steam 热榜，整理原创机制           | [灵感库](inspiration.zh-CN.md)                                                                                    |
| 通过现有 Daemon 调用模型生成 Web 工程 | [生成流程与授权边界](generation.zh-CN.md)                                                                         |
| 构建原生 Creator Web Mobile           | [Windows 构建器](../../tools/yx/cocos/build-web-mobile.cjs)                                                       |
| 对新游戏编写真触控用例                | [通用浏览器驱动](../../scripts/yx/cocos-touch-smoke.py)                                                           |
| 准备抖音导出、官方 IDE、合规资料      | [构建预检](douyin.zh-CN.md) · [Windows 工具](douyin-tools-windows.zh-CN.md) · [发布材料](douyin-release.zh-CN.md) |
| 复用侧边栏、存储、音频与广告契约      | [侧边栏](sidebar-visit.zh-CN.md) · [平台接口](platform-sdk.zh-CN.md) · [广告](rewarded-video.zh-CN.md)            |
| 队列、隔离、批次与验收计数            | [队列](queue.zh-CN.md) · [沙箱](sandbox.zh-CN.md) · [批次](batch.zh-CN.md) · [运维](operations.zh-CN.md)          |
| 了解原工作台开发范围与历史            | [架构](architecture.zh-CN.md) · [开发清单](roadmap.zh-CN.md) · [历史游戏位置](game-archives.zh-CN.md)             |

## 基线保留与移出

保留 `src/ packages/ resources/` 工作台与内置模板，`tools/yx/` 通用 CLI、模拟夹具，`deploy/yx/` 的核心服务。`packages/games/` 是工作台多人游戏服务，不是个人游戏产物，不能按目录名误删。

移出 main 的是独立游戏工程、生成的可玩 HTML、专用回放脚本和逐游戏截图；它们保留在[原分支](game-archives.zh-CN.md)。工作流中的 Echo Gates **公开需求文本和断言 JSON**只作为既有协议回归夹具保留，不是可玩游戏或源码；新游戏调用务必传自己的 `--prompt-file`。

本机现有工作台和试玩端口不因检出 main 自动启动、停止或更新。先检查服务归属，不占旧端口，不清卷，不复用游戏 AppID。
