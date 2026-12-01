# P2-13：游戏侧激励视频（单点位）

[rewarded-video.js](../../tools/yx/douyin/rewarded-video.js) 是复制进游戏工程的 ES 模块，无依赖，不进编辑器或 Daemon。它只给玩法返回一次观看结果，不直接改金币、复活次数或存档。**只有 `show(opportunityId)` 的返回值为 `"completed"` 才能发奖。** Web、没有广告和看不完广告都要能继续普通玩法。

## 接线：一个适配器，一个发奖入口

游戏入口用与 `createGamePlatform` 相同的 `host` 创建适配器。`adUnitId` 由项目方在运行时传入；不填就关闭广告，不要在模板、测试、日志里放真实点位。把适配器注入玩法，不在按钮、计分或前后台回调中直接使用 `tt`。

```js
import { createRewardedVideo } from "./rewarded-video.js";

const video = createRewardedVideo(runtimeConfig.rewardedAdUnitId, host);
reviveButton.visible = video.available;

// 玩家主动点击。一次阵亡只有一个机会 ID，不能按每次点击生成新 ID。
async function onReviveClick(round) {
  if ((await video.show(round.reviveOpportunityId)) === "completed") {
    game.reviveIfStillEligible(round.reviveOpportunityId);
  }
}

// 在持有者销毁时调用 video.dispose()；不是在小游戏 onHide 时销毁。
```

- `createRewardedVideo(adUnitId, host = globalThis)` 不加载、不展示广告。`available` 仅表示点位非空、存在工厂且适配器未停用，不保证有填充、账号有权、实例完整或当前空闲。
- `show(id): Promise<string>` 需要稳定、非空的业务字符串（支持广告时，传错 ID 抛 `TypeError`）。相同 `tt` 和本模块共享一个原生槽位；并发调用立即得 `busy`，不排队、不返回第一次展示的 Promise。`already-completed` 表示该机会已给出过一次肯定结果，**不是补发信号**。取消/失败不消费机会；销毁确认后可由玩家主动重试，绝不自动弹出。
- 其余非发奖结果：`cancelled`（已关闭，但未明确完整观看）、`unavailable`（未配置、不支持或已停用原生槽位）、`failed`（平台错误/拒绝/返回异常）、`timeout`（等待超时）、`disposed`（调用方已结束适配器）。非成功时保留普通重开/返回路径。
- 去重范围是同一模块、同一 `tt` 对象的**本次游戏运行**，跨场景重建适配器仍记得已完成 ID；不要给同一宿主打包多份模块或绕过它创建广告。新局使用独立机会 ID。游戏仅在一个处理函数里消费结果，按 ID 核对机会仍有效；若奖励跨重启，需由游戏把机会已消费标记与奖励一并持久化。本地契约不是到账、服务端防作弊或跨设备幂等保证。

## 判定与回收

1. 玩家请求时才 `tt.createRewardedVideoAd({ adUnitId })`；先注册 `onError` 和 `onClose`，再 `load()`，其 Promise 成功后才 `show()`。不开“激励再得”，不依赖 `onLoad`，一轮最多各调用一次。缺少监听及对应 `off`、`destroy` 等必要方法即不展示。
2. 加载中忽略 `close`。调用原生 `show()` 后锁存**第一个** `close`；若展示 Promise 尚未完成，先等待。必须同时有展示成功和 `event?.isEnded === true` 才返回 `completed`。`false`、空参数、字符串、仅有 `count`（含分享替代信号）都不算。同步异常、Promise 拒绝或结算前的 `onError` 都不发奖。结果一旦确定，重复和晚到回调不再生效。
3. **没有 `close` 不推断看完。** 从本次请求开始保守等待最多 180 秒的 JS 定时器时间；宿主暂停 JS 时不保证墙钟准点。到期或显式 `dispose()` 时本地等待结束，清定时器，以原函数 `offClose` / `offError`，尝试原生 `destroy()`。`dispose()` 幂等，不能证明原生画面已关闭。不要从游戏恢复前台、`show()` 成功、按钮恢复可点等信号发奖。
4. 官方实例全局唯一。为隔离两次观看的无标识回调，本实现不复用旧实例；**等 `destroy()` 返回的 Promise 成功才允许重建**。挂起期间返回 `busy`；若创建异常而未拿到可销毁的实例，或销毁缺失、抛错、拒绝、未返回 Promise，本次宿主运行停用广告，不通过重建适配器或定时器强行解锁。普通游戏不用等销毁确认。

官方依据（小游戏 JavaScript API，而非小程序或其他平台）：[创建与能力前提](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/ads/tt-create-rewarded-video-ad)、[全局唯一实例](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/ads/rewarded-video-ad/rewarded-video-ad)、[加载和展示注意事项](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/ads/rewarded-video-ad/videoAdNotice)、[show](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/ads/rewarded-video-ad/rewarded-video-ad-show)、[onClose](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/ads/rewarded-video-ad/rewarded-video-ad-on-close)、[destroy](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/ads/rewarded-video-ad/rewarded-video-ad-destroy)。`destroy` 自基础库 1.92.0 起支持；旧库不能安全销毁时，此适配器选择不可用。`isEnded === true` 是本游戏的严格判定，不用 `count` 换算奖励。

## 验证边界

```bash
node --unhandled-rejections=strict --test tools/yx/douyin/rewarded-video.test.mjs
```

本地测试使用注入的 `tt` 替身、可控 Promise 和虚拟定时器，无账号、真实广告、上传或收费。它能核对游戏侧竞态和结果，**不能代替授权真机**。项目方仍需记录设备/系统/基础库与游戏版本，分别实测完整观看（奖励一次）、提前关闭（零次）、无填充/加载或展示失败（零次）、连点、前后台切换与场景退出后晚到事件（不重复、不串局）。真机广告、真实计费/结算、审核回执均为**未验证**。
