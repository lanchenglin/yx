# P2-12 游戏侧适配：一次拨灯，一声闸响

[共享适配器](../../tools/yx/douyin/platform.js) 是注入已有游戏场景的 ES 模块，不是引擎、工作台插件或新的发布包。这里给[原有存储、前后台和游客登录契约](douyin.zh-CN.md#游戏模板可共用的小接口可选)增加**单次短音效**；不改变旧方法的签名或存档格式。

[雾港灯闸（Fog Locks）](../../tools/yx/douyin/demo/index.html)是独立的原创单场景用例。按一盏灯，它和相邻灯同时翻转；全亮则渡船靠岸。玩法控制器 [openLocks](../../tools/yx/douyin/demo/locks.js) 只接收 `platform`、音源和绘制函数：有声和无声走同一条胜负路径。[Web 入口](../../tools/yx/douyin/demo/web.js) 直接导入 `../platform.js`；tt 替身测试使用同一个控制器和适配器。没有 SDK 副本或额外运行依赖。游戏、波形与音效按仓库 [Apache-2.0](../../LICENSE) 授权，无第三方媒体。没有改动 [Foldpost v1](template.zh-CN.md) 的模板、发行标记、封面、许可证、哈希或回归脚本。

## 在已有场景里接入

```js
// scene 在前台创建；webData 为内联 WAV，packagePath 为 tt 包内实际文件路径。
const click = platform.createSound({ webData, packagePath });
click.setMuted(platform.read("muted") === "1");
function onPlayerMove() {
  // 绑定真实触摸、按钮或键盘输入
  applyMove();
  void click.playFromGesture(); // 在手势栈内请求；不等待，不影响玩法
}
// 退出场景时：解绑自己的输入，再调用 click.dispose()。
```

| 调用                                    | 契约                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSound({ webData, packagePath })` | 每个对象同时最多一声。不在创建时预载或播放。Web 使用 `Audio`，只接受 `data:audio/wav;base64,…`；tt 使用 `createInnerAudioContext`，只接受包根相对的 `.wav`，路径段用字母、数字、下划线或连字符。只需提供当前目标的字段；配置非法抛 `TypeError`，不尝试远程地址。                                              |
| `playFromGesture(): Promise<boolean>`   | 仅在玩家实际输入回调中**同步调用**，不要放在启动、定时器、`onShow` 或 `await` 之后。Web 可查时检查 `navigator.userActivation.isActive`，也处理 `play()` 被浏览器拒绝；tt 的手势来源由输入层保证，不把替身当作系统手势鉴权。`true` 表示本次播放请求获接收，不是听到、播完或系统授权的证明；tt 仍可能异步报错。 |
| `setMuted(boolean)`                     | 静音立即停止、释放；取消静音不补播。偏好由游戏用自己的存储命名空间保存。`write` 返回 `false` 时只保证本次会话。                                                                                                                                                                                               |
| `dispose()`                             | 幂等。解绑该对象的前后台监听，停止并释放当前声音；之后请求均为 `false`。场景仍需取消**自己的** `onVisibility` 订阅。                                                                                                                                                                                          |

后台（Web `document.hidden` / tt `onHide`）立即停声，前台只允许**下次手势**发声。Web 初始隐藏也不播；tt 场景从前台挂载后跟随 `onHide/onShow`。生命周期不能完整订阅、音频 API 缺失、播放抛错或拒绝时，适配器不让玩法失败，也不回退到另一个平台。连点替换旧声；自然结束、原生错误和销毁都移除监听，Web 暂停并清理 `src`，tt 停止并 `destroy()`。旧播放的迟到回调不触及新声。这里不做背景音乐、混音、预载或后台续播。

示例的[波形函数](../../tools/yx/douyin/demo/click.js)生成 120 ms、8 kHz、单声道 PCM。Web 在内存生成；tt 将同一份 [click.wav](../../tools/yx/douyin/demo/click.wav) 随游戏打包，例如放在包根的 `demo/click.wav`。测试逐字节比较两者。Web 的 CSP 只允许 `data:` 媒体，既不需要 CDN，也不从回环服务器请求 WAV。

## 本地复验

在仓库根目录执行，无需安装游戏依赖；打开静态服务终端打印端口下的 `/demo/`（不是用 `file://` 打开 HTML）。

```sh
node --test tools/yx/douyin/platform.test.mjs
python3 -I -m http.server 0 --bind 127.0.0.1 --directory tools/yx/douyin
```

1. 首帧 `Off / Lit / Off`、0 步，不播放。点 **Port** → `Lit / Off / Off`、1 步；只有这次输入才请求音效。
2. 点 **Mute**，再点 **Starboard** → 全亮、`Ferry docked · Turns: 2`，不发声，胜利后不能再拨灯。**New watch** 恢复初始棋面，不改变静音。
3. 刷新后仍显示 **Unmute**；静音拨左灯，解除静音不补播。Tab 聚焦右灯，空格可完成第二次靠岸。用浏览器 Network 核对只加载页面和本地模块，没有 HTTP 媒体请求。

本次用带沙箱的桌面 Chrome 155.0.8059.39、390 × 740 触摸视口操作上述控件；两次非静音输入观察到原生 `playing → ended`，静音输入没有播放请求，没有页面或控制台错误。**不是扬声器听测。** Node fixture 另测后台停声、前台不补播、API 缺失、拒绝、快速重入、迟到回调和销毁；`tt` 的结果仅是替身契约，不是官方开发者工具运行记录。

## 还需哪些验收

- **授权设备与工具：**需要实际工程、包和 AppID。分别在抖音开发者工具、授权 Android/iOS 设备记录包版本、基础库、客户端及系统，验证包内 WAV 路径/格式、首次触摸可闻性、系统静音/音量和来电或音频焦点中断。切后台、回前台、反复进出场景后应无残音、无自动重播、无重复回调；清后台后再进验证偏好，单独验收真实登录取消与存储失败。桌面 Chrome 不覆盖这些条件。
- **广告单独验收：**本演示不导入广告、发奖或调用平台上传/提审。生产广告不属于本次交付；须在 P0-05 闸门通过、项目方提供授权测试位和设备之后，另验完整观看、提前关闭、加载失败、中断及重复回调，只有满足条件才发奖且仅一次。此处不为广告、真机、引擎选型或发布签收。

## 需要广告的游戏如何组合

游戏入口可改用 [createGameServices](../../tools/yx/douyin/game-services.js)：`createGameServices("my-game.v1", { rewardedAdUnitId }, host)` 返回上述 API 加 `rewarded`。不填点位、Web 或平台不支持时，`rewarded.available` 为假；构造时不会展示广告或访问网络。只有玩家主动选择时才调用 `rewarded.show(opportunityId)`，销毁时调用 `rewarded.dispose()`；奖励判定和独立真机验收见[激励视频契约](rewarded-video.zh-CN.md)。离线演示只需基础 SDK，不必引入广告。
