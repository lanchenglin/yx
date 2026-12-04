# 首版本地验收 — 2026-12-04

## 范围与结论

这是原创玩法首版的本地验证，不是发布、留存或收入证明。分支 `feat/sky-farm`，游戏 `games/returnline`，引擎 Creator 3.8.8。源码与最终 Windows 工作副本逐文件核对；Creator 自动将场景内部 ID 规范化为场景资源 UUID，已检查差异并同步回源码。

| 项目 | 结果 | 覆盖与限制 |
| --- | --- | --- |
| 规则／平台／存档 | 通过 53/53 | Node 22.19 无网络只读容器；24 规则 + 27 平台 + 2 存档 |
| Cocos 严格类型 | 通过 | 本机 Creator 生成环境声明 + 引擎 cc.d.ts，ES2017 strict |
| Web 真实导出 | 通过 | `returnline-web-003`，Creator 实际退出码 36 |
| Web 实际触屏 | 通过 | 首页、移动、折返、暂停、触摸取消、改装、自然死亡、免费重开、刷新存档；见 web-receipt.json |
| 广告 UI 接线 | 通过（离线替身） | 取消无奖励、完成复活一次并停在暂停、同局第二次死亡不再复活、旧局迟到完成不影响新局；见 ad-fixture-receipt.json |
| 抖音真实导出 | 通过 | `returnline-douyin-002`，Creator 实际退出码 36 |
| 抖音静态包 | 通过 | 引擎／平台／入口／场景／本地资源／与授权测试清单身份匹配；3,397,680 字节本地文件，不是平台压缩计费包体 |
| 官方模拟器基础流程 | 通过 | 基础库日志 4.33.0.1；本项目窗口确认后真实点击：首页、训练、自然死亡、免费重开、暂停、返回首页、刷新后保留 10 分及 00:11 记录 |
| 官方模拟器完整战斗 | 未测 | 未完成三守卫通关、原生拖动折返全流程、侧边栏往返、前后台全覆盖 |
| 手机真机／听感 | 未测 | 没有远程预览、上传或设备测试 |
| 真实广告／收益 | 未测 | 无本游戏真实激励视频位；替身从测试 context 注入，不在生产源码或导出中 |
| 长局难度与留存 | 未验证 | 规则全通关测试为受控战斗场景，不能代替真人实战。随机输入的短局会失败，不以此证明难度合适 |

## 保留的失败及警告

- 第一次 Web 导出后，严格类型检查发现组件方法 `start(mode)` 与 Cocos 生命周期签名冲突；改名 `beginRun` 后重新导出，最终源码类型检查通过。
- 第一次浏览器驱动在已经结束触控后又发送 touchEnd，CDP 拒绝。修复驱动跟踪手指状态，保留 `/tmp/returnline-browser-001` 失败回执；随后两轮完整回归通过。
- Web 的真实 touchCancel 会产生 Cocos 引擎 `Ignored attempt to cancel a touchcancel event with cancelable=false` 警告。保留在回执 `engineWarnings`，游戏输入清零并暂停的断言通过，其他运行错误为零。
- 模拟器第一次截到黑色启动帧；日志已加载 Main.scene 后重截图，出现真正游戏首页。启动帧不计作通过。
- 模拟器 QA 的外层 `globalThis.cc` 和只读游戏探针不可见；未绕过运行时隔离，基础验收按连续实际截图及刷新后的可见记录，不宣称拿到了实时内部状态。
- 模拟器首次有引擎首次缓存缺失、500KB 文件不做 ES5 转换及非 passive 触控监听警告；未清缓存或关闭平台检查。最后一次 PowerShell console JSON 过滤遭编码解析错误，不能据此宣称 console 全部清零。

## 产物位置（均未提交导出包）

- 源工程：`games/returnline/`
- Windows 最终工作副本：`D:\YXGames\Returnline-003`
- Web：`D:\YXBuilds\returnline-web-003\build\web-mobile`
- 抖音导入目录：`D:\YXBuilds\returnline-douyin-002\build\bytedance-mini-game`
- 仅回环试玩：`http://127.0.0.1:43148/`

没有调用真实广告、远程预览、上传、提审、发布、git commit 或 push。没有关闭其他游戏窗口、清共享存储或修改主分支。构建结果 JSON 保留当时的 not_run 字段；后续验证以本记录与独立回执为准，不改写历史构建报告。
