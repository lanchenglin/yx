# 开发环境：Windows 构建，WSL 开发与测试

**从 main 开新游戏，请先读[完整开发手册](new-game-workflow.zh-CN.md)。** 该手册包含本机已验证的工具路径、版本、工作树创建、Windows 构建调用、规则测试、真实 Chrome 触控和抖音待办。本页保留跨机器也适用的分工。

| 在哪里做         | 负责什么                                                                                                    | 不要混用                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Windows 原生桌面 | Creator **3.8.8** 打开新游戏的独立工程，编辑 `assets/Main.scene`，构建 Web Mobile 或获指定 AppID 的抖音目标 | 用 `CocosCreator.exe`，不是 Dashboard；不能拿 Web 包提交抖音 |
| WSL2 / Linux     | Git、AI 工作台、Docker、规则测试、构建产物的浏览器触控验收                                                  | 不把 Creator 塞进 Daemon，不向游戏提供工作台凭据             |

## 源码和工作副本

1. main 不含某款游戏。先从 main 建 `feat/<slug>` worktree，在该分支创建 `games/<slug>/`；项目和场景使用独立 UUID，`.meta` 跟源码提交。
2. Windows 可直接打开 Windows 克隆中的游戏目录，也可以使用 WSL 源码的本机副本，例如 `D:\YXGames\MyNewGame-001`。首次复制只向**不存在的目录**操作；已有副本可能含尚未回写的场景，先比对，禁止镜像删除。
3. 回写前关闭该工程，比较后带回有意修改的 `assets/`、`.meta` 和必要 `settings/`。不提交 `library/ temp/ local/ profiles/ build/ logs/`。
4. Windows 工具传 Windows 绝对路径；WSL 可用 `wslpath -w`。输出放在工程之外的全新目录，不改旧导出来凑通过。

## 原生 Web Mobile 构建

在 Windows PowerShell 中，把示例路径改为实际位置；先关闭这个工程的编辑器：

```powershell
$repo = 'D:\src\yx'
$project = 'D:\YXGames\MyNewGame-001'
$editor = 'D:\CocosEditors\Creator-3.8.8\CocosCreator.exe'
$buildRoot = 'D:\YXBuilds'
New-Item -ItemType Directory -Path $buildRoot -Force | Out-Null
$out = Join-Path $buildRoot ('my-new-game-web-' + [guid]::NewGuid().ToString('N'))
& node.exe (Join-Path $repo 'tools\yx\cocos\build-web-mobile.cjs') --project $project --creator $editor --out $out
if ($LASTEXITCODE -ne 0) { throw "检查 $out 内的 result.json 和日志" }
```

[构建器](../../tools/yx/cocos/build-web-mobile.cjs)读取真实 Creator 退出码 **36**，再核验引擎、目标、场景 UUID 和本地资源。不以“生成了 HTML”判成功。WSL 直接调用该 Windows 脚本的已验证方式见[开发手册](new-game-workflow.zh-CN.md#4-wsl-源码--windows-新工作副本--真构建)。

## 试玩和证据

仅服务已核实的 `build/web-mobile`，绑定 `127.0.0.1` 的空闲端口。不要公开仓库根、构建日志、配置或源码。用全新无凭据的 Chrome context，真实触控、截图并看图；用只读组件状态断言赢输和存档，不调用内部通关方法。

[通用触控驱动](../../scripts/yx/cocos-touch-smoke.py)接受新游戏自己的用例 JSON；[开发手册](new-game-workflow.zh-CN.md#5-测试分三层缺一层就如实记未测)给出执行命令。历史游戏源码、专用驱动和回执在 `feat/private-game-platform`、`feat/cloud-haul` 等游戏分支，不再是 main 的运行依赖。已有试玩服务不会因整理 main 自动停止。

## 账号与交付边界

- 无 AppID 也可创建玩法、真构建 Web、真实浏览器触控及平台替身测试。
- Creator 登录、条款或验证码由项目方在官方窗口完成，不收集凭据。
- 每款新游戏使用获指定的新 AppID；按[抖音构建](douyin.zh-CN.md)、[Windows 工具](douyin-tools-windows.zh-CN.md)和[发布清单](douyin-release.zh-CN.md)分别记录构建、模拟器、真机、上传与审核状态。
- 手机预览会上传包，不等于纯本地测试；没有明确授权就不执行。Web 测试不等于抖音或真机通过。

参考：[Creator 下载](https://www.cocos.com/creator-download) · [Creator 3.8 安装指南](https://docs.cocos.com/creator/3.8/manual/zh/getting-started/install/)。
