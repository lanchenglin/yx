# 通用 Cocos 抖音侧边栏适配

[SidebarVisit.ts](../../tools/yx/cocos/adapters/SidebarVisit.ts) 是 Creator 3.8.8 的普通 TypeScript 模块，不是要挂到场景上的组件。它只检查首页侧边栏是否可达、响应玩家主动跳转、辨认已收到的前台事件。**导入模块不会增加按钮；返回 `opened` 不等于完成复访。** 不需要 AppID 或 npm 包，不联网，不登录，不接广告、计费、奖励、埋点或上传，不写存储。

## 三个判断不能互相替代

| 问题                                     | 官方依据                                                                                                                                                                                                                                  | 本模块的用法                                                                                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 当前基础库提供这两个 API 吗？            | [`tt.canIUse`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/foundation/tt-can-i-use) 是同步能力检测。两个场景 API 均从基础库 2.92.0 起支持。                                                | 只在 Creator 的 `BYTEDANCE` 构建取 `tt`。要求两个方法可调用；若有 `canIUse`，还要求 `canIUse('checkScene')`、`canIUse('navigateToScene')` 均为真。没有 `canIUse` 仍须通过实际的场景检查；不按版本号或宿主名称猜测。                              |
| 当前宿主存在可跳转的首页侧边栏场景吗？   | [`tt.checkScene({ scene: 'sidebar' })`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/open-capacity/sidebar-capacity/tt-check-scene) 的成功回调中，**`isExist === true`** 才是肯定答案。     | `check()` 返回 `true` 才展示。`scene: 'sidebar'` 是要检查／跳转的**目标**，不是玩家当前所在的位置。即便检查通过，实际跳转仍可能失败。                                                                                                            |
| 本次回到游戏，实际来自首页侧边栏卡片吗？ | [`tt.onShow`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/foundation/system/lifecycle/tt-on-show) 的**最新**事件，顶层 `launch_from === 'homepage'` **且** `location === 'sidebar_card'`。 | 只读 `lastShowFromSidebar`：字段匹配为 `true`，两字段齐全但不匹配为 `false`，未观察到／字段缺失／已销毁为 `null`。每次事件覆盖上次结果；不读 `query`，不用场景码、`showFrom`、点击或导航成功来补证。`homepage_expand` 是另一位置，不当作该卡片。 |

[`tt.navigateToScene({ scene: 'sidebar' })`](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/open-capacity/sidebar-capacity/tt-navigate-to-scene) 的成功回调只确认**去程**；玩家是否在侧边栏点击游戏，是之后独立发生的事。[官方技术指南](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/open-ability/Introduction-for-tech) 要求在 `game.js` 启动时同步监听 `tt.onShow`，以免漏掉冷启动。本模块在 **`createSidebarVisit()` 时**同步订阅，并在 `dispose()` 时只取消自己的监听。缺少可成对使用的 `onShow` / `offShow` 时不订阅，来源保持未知，但不阻塞跳转。组件 `onLoad` 才创建实例，可能已经错过首次事件；不能把它当成完整冷启动归因。当前 [EchoGates 组件（历史分支）](game-archives.zh-CN.md) 已在真实游戏中接线；仅监听已收到的事件，不替代正式 `game.js` 的早期启动监听，且不把冷启动来源未知或玩家跳转成功算作复访。

## UI 接线

先把通用模块复制到新游戏的 `assets/SidebarVisit.ts` 并生成独立 `.meta`，再从同目录 `import { createSidebarVisit } from './SidebarVisit'`。每个 UI 生命周期复用一个实例；若以后需要完整冷启动来源，由更早的小游戏启动层创建并持有实例，UI 借用，不重复注册。

```ts
// 以下是 UI 持有实例时的接线示意。button 是已创建的 Cocos Node。
const visit = createSidebarVisit();
let alive = true;
async function refresh() {
  button.active = false;
  const available = await visit.check();
  if (alive) button.active = available;
}
void refresh();

// 交给现有 bindTap：仅在玩家确认点按的 TOUCH_END 调用，TOUCH_CANCEL 不调用。
bindTap(button, () => {
  void visit.open().then((result) => {
    if (!alive) return;
    if (result === "failed" || result === "unavailable") button.active = false;
    // busy 忽略；opened 不提示「已复访」。下次显示面板时可再次 refresh()。
  });
});

// 放到持有者的 onDestroy：先阻止晚到的 Promise 回写 UI，再释放实例。
// alive = false;
// visit.dispose();
```

按钮可写「去首页侧边栏」。不要自动跳转，不要在点击回调里先 `await check()`、等待动画或经过定时器。普通 Web（即使页面挂了同名 `tt`）、没有 `tt`、缺少 API、检查失败或还没查完，都保持隐藏。这个入口不是礼包、用户中心或公告。

- `check(): Promise<boolean>`：每次新检查使旧许可失效；同时发起的检查共享同一个请求。失败、异常、无回调超时、销毁都返回 `false`。
- `open(): Promise<'opened' | 'unavailable' | 'failed' | 'busy'>`：已有肯定检查结果时，在本次调用栈内直接调用导航。`unavailable` 表示没有许可、能力不可用或实例已销毁；`busy` 表示本实例已有导航待回调；`failed` 表示宿主失败（含取消）、抛错或超时，不代表玩家一定没有跳走。失败后须重新检查才能重试，不自动重试。
- `dispose(): void`：可重复调用；待处理的检查立即返回 `false`、导航返回 `unavailable`。本地每次调用最多等待 3 秒的 JS 定时器（切后台可能延后）；首个终态生效，重复或过期回调无效。释放锁、超时或销毁都不能撤销已交给宿主的导航。

## 已验证与待验证

从仓库根目录运行 `node --test tools/yx/cocos/test-sidebar-visit.mjs`（Node 24；无需安装依赖）。[回归](../../tools/yx/cocos/test-sidebar-visit.mjs) 加载通用 TS 适配器，只替换 `cc/env` 的构建常量与 `tt` 宿主；覆盖 Web 隐藏、能力否决、`isExist` 真／假、同步点击跳转、重复点按、取消、超时、乱序回调、销毁及最新来源覆盖。它不模拟平台 UI，也不能证明已通过平台审核。

接好 UI 并取得真实 AppID 后，用抖音开发者工具测试包按[技术指南](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/open-ability/Introduction-for-tech)跑通去程和回程：普通启动 → 点击按钮 → 出现侧边栏 → 从侧边栏点击游戏 → 检查最新 `onShow`；对照一次普通切后台再返回，不能沿用上一次肯定来源。另测冷启动与热启动、失败时不阻塞游戏、Web 构建不显示按钮。未上线游戏在真机侧边栏的可见性受平台测试配置影响，必要时按指南添加测试设备／申请测试支持。[官方运营说明](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/operation1/user-ops/-retention/sidebar)包含礼包任务和审核要求；本次仅准备无奖励的导航及来源适配，不作审核结论。
