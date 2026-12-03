# 晚霞裁缝铺 · Sunpatch

给晚霞巷的三户人家裁窗帘。订单尺寸开局就可见，没有计时；每一刀只切起笔的那块布，不能把碎布拼回去。

**怎么玩：** 对准布内的横线或竖线，沿线划一小段再松手（鼠标可按住拖动）。轻点尺寸相合的布，横竖都能挂。轻点还没亮的窗户，可以把它的纸样放在现有余布上比尺寸；「重铺这匹布」只重置当前题。

**十二匹晚霞：** 委托簿分普通、困难、高级，各四关，一开始全部开放。普通学习尺寸、旋转和留整布；困难有不同的先后裁法陷阱；高级每关有一户标明「落日」委托，交付的整块布必须包含完整太阳，只有圆心或半轮太阳不算。所有订单开局可见。三册的关卡数据在 [Orders.ts](assets/Orders.ts)，解法验证在 [routes.json](test/routes.json)。

**返回与存档：** 翻开委托簿后点「返回当前布匹」可继续本题，选择其他题才重铺。本机只保存通关章，不保存裁到一半的布；刷新后重新选题。拒绝存储时仍可玩全部关卡；无法识别的旧数据不改写。

## 打开工程与试玩

用 **Cocos Creator 3.8.8** 打开本目录，在 [Main.scene](assets/Main.scene) 中预览，或参照[仓库的 Windows Web Mobile 构建步骤](../../docs/yx/windows-wsl.zh-CN.md#windows-复建-web-mobile无需-appid)，将 `--project` 改为这份工程的 Windows 副本。只提供构建输出目录，不要提供工程根目录：

```sh
python3 -I -m http.server 43129 --bind 127.0.0.1 --directory /path/to/build/web-mobile
```

打开 [本机试玩](http://127.0.0.1:43129/)。玩法、图案、字形资源均在本地，无需登录。游戏自带的中文字体是 Noto Sans SC 的静态子集，见[素材声明](NOTICE.md)。

## 抖音适配与构建边界

- **安全区：** 抖音目标读取屏幕安全区与胶囊位置，在同一父节点中缩放画面和触摸命中区域，避开顶部胶囊及底部手势区域；胶囊接口不可用时保留顶部余量。Web 不启用抖音 API。
- **存档：** 继续使用 Creator 的 `sys.localStorage` → `tt.getStorageSync/setStorageSync` 适配，兼容抖音首次读取的空字符串。损坏或读不出的存档不覆盖；写入失败时允许继续玩，收工单提示通关章只在本次保留。
- **前后台：** 隐藏、恢复或窗口尺寸变化都会清掉未完成手势，后台拒绝新触摸，返回后必须重新起笔。
- 不引入登录、联网、广告、支付、分享奖励或个人资料权限。

[douyin-build.example.json](douyin-build.example.json) 固定了本游戏场景与竖屏抖音目标，AppID 刻意留空，不借用其他游戏身份。先在本机复制为 `douyin-build.local.json`（已忽略），填写**本游戏获配的 AppID**；在 Creator 构建面板确认并导出配置，按[现有抖音构建步骤](../../docs/yx/douyin.zh-CN.md#构建一个本地测试目录)执行。输出使用全新目录。官方工具导入的是含 `project.config.json` 的抖音构建目录，不是源码或 Web 包。

```sh
python3 -IB tools/yx/douyin/douyin.py preflight \
  --project games/sunpatch --profile games/sunpatch/douyin-build.example.json
```

模板预检应返回 `incomplete / missing_appid`（退出码 3），不是可发布包。见[本轮适配与构建回执](../../docs/yx/evidence/sunpatch-platform/acceptance.json)、[触屏回归](../../docs/yx/evidence/sunpatch-platform/phone.json)及[鼠标回归](../../docs/yx/evidence/sunpatch-platform/small.json)。当前没有 Sunpatch 专用 AppID：**抖音导出、静态产物验证、官方模拟器、真机均未测**。接入后还需验证刘海屏／小屏胶囊遮挡、首次保存重进、十二题、落日拒收及前后台；Web 与接口替身测试不能替代这些。未上传、未提审。

## 验证

在仓库根目录运行。第一项使用 Node 24；后两项需要已启动的预览服务、Python Playwright 和本机 Chrome，截图输出目录应尚不存在。

```sh
node --test games/sunpatch/test/*.test.mjs
python3 -IB scripts/yx/sunpatch-smoke.py --port 43129 --out /tmp/sunpatch-touch-run
python3 -IB scripts/yx/sunpatch-smoke.py --port 43129 --small --out /tmp/sunpatch-mouse-run
```

本次十二关版 Creator Web Mobile 构建返回成功码 36。Chrome 155 在 390×844 触摸与 360×640 鼠标视口均完成十二题、同尺寸错图案拒收、自由选册、翻册返回保留裁片、第二题裁错后重铺和刷新后读回十二枚通关章。另验证直接只玩第四题不会误报整册完成。十三项测试检查全部固定解法、太阳边缘包含、非法操作、格子覆盖、空存档、异常存储、安全区与胶囊替身；游戏源码通过 Creator 公共 API 类型检查。适配后再次 Web 构建成功并完成两种尺寸的十二题回归，额外通过 Cocos 隐藏／恢复事件模拟验证中断划裁不会落刀（不是抖音真机事件验证）。

首轮测试预览服务停止响应，导致首屏等待超时；改用稳定的独立后台服务后，两种输入均通过，并对最终构建复测。没有构建抖音包，未进行真机、外部玩家或宿主全量回归测试。自动通关证明有解，不代表三档难度已经过玩家体验校准。

[选册实拍](../../docs/yx/evidence/sunpatch-tiers/book.png) · [同尺寸错图案](../../docs/yx/evidence/sunpatch-tiers/wrong-motif.png) · [高级收工](../../docs/yx/evidence/sunpatch-tiers/advanced-complete.png) · [触屏回执](../../docs/yx/evidence/sunpatch-tiers/phone.json) · [鼠标回执](../../docs/yx/evidence/sunpatch-tiers/small.json)

## 更新中文字体

新增中文文案后，使用 Python `fontTools` 和本机合法的 Noto Sans SC 可变字体生成新子集。脚本不下载字体、不覆盖输出，检查后再替换 `assets/resources/SunpatchType.ttf` 并重建；字体声明和完整 OFL 条款会嵌入产物。

```sh
python3 -I scripts/yx/sunpatch-font.py --source /path/to/NotoSansSC-VF.ttf --out /tmp/sunpatch-new.ttf
```
