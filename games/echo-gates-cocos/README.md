# 《回声闸门》· Cocos Creator 2D 样板

用 **Cocos Creator 3.8.8** 打开本目录，而不是整个工作台仓库。入口场景为 [assets/Main.scene](assets/Main.scene)，其 Canvas 已绑定 [EchoGates 组件](assets/EchoGates.ts)。门、脉冲灯、状态文字和按钮都是 Creator 原生节点；没有用 DOM/网页 iframe 模拟游戏，没有联网依赖，也不需要 AppID 才能试玩。

**玩法：** 在 390×844 竖屏画面内点亮起的门。顺序为中、左、右，每次加一分，三门全中获胜；点错立即失败。胜负之后点门不再计分，按 **Restart relay** 可重开。文本、亮色和三角指示同时标记下一扇门。画面与原型[原创需求](../../docs/yx/evidence/echo-gates-astra/brief.txt)一致，程序图形由本项目绘制，场景模板来源见 [NOTICE](NOTICE.md)。

**开发流程：** Windows 编辑与构建游戏，WSL 运行 AI 工作台；参考[双系统分工和构建步骤](../../docs/yx/windows-wsl.zh-CN.md)。若要修改玩法，改组件、保存场景并连同对应 `.meta` 入库，不直接编辑导出的 `index.js`、引擎包或缓存。

**平台边界：** 当前这个单场景没有登录、广告、支付或云存档。Web Mobile 是本地可玩验证，不是抖音可提审包；真实 AppID、官方工具、授权设备及合规验收见[抖音交付清单](../../docs/yx/douyin-release.zh-CN.md)。
