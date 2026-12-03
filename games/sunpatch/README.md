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

[douyin-build.example.json](douyin-build.example.json) 固定了本游戏场景与竖屏抖音目标，AppID 刻意留空。正式交付前在本机复制为 `douyin-build.local.json`（已忽略），填写**本游戏获配的 AppID**；在 Creator 构建面板确认并导出配置，按[现有抖音构建步骤](../../docs/yx/douyin.zh-CN.md#构建一个本地测试目录)执行。输出使用全新目录。官方工具导入的是含 `project.config.json` 的抖音构建目录，不是源码或 Web 包。经用户明确授权，本次本地验证使用已有游戏 AppID；该值和实际构建配置只在仓库外保存，不代表本游戏拥有正式发布身份。

```sh
python3 -IB tools/yx/douyin/douyin.py preflight \
  --project games/sunpatch --profile games/sunpatch/douyin-build.example.json
```

空 AppID 模板预检仍返回 `incomplete / missing_appid`（退出码 3），不是可发布包。[初次适配回执](../../docs/yx/evidence/sunpatch-platform/acceptance.json)保留当时“未构建”的历史状态；后续借用 AppID 的正式与调试目标均真实构建成功（Creator 36），并通过抖音静态结构检查。正式发布仍需本游戏专用 AppID；未进行真机、远程预览、上传或提审。

**官方模拟器取证：** 使用 `debug: true` 的独立构建，组件会打印 `[SUNPATCH_STATE]` 状态和 `[SUNPATCH_INPUT]` 起止坐标；正式构建不输出这些调试日志。官方 `miniapp-execute-js` 位于外层模拟器，不能用读不到 `cc` 判断游戏未启动。测试驱动 [sunpatch-douyin-smoke.py](../../scripts/yx/sunpatch-douyin-smoke.py) 配对同窗口 console、截图与坐标输入。IDE 4.5.7 的滑动分发实测可能额外套用窗口变换，与点击不同；驱动在委托簿非交互背景测量，再核对每次实际 DOM 触点误差小于 2 CSS 像素。校准只作用于测试输入，不改游戏坐标和裁布规则。

### 本次官方模拟器结果

**通过四个代表关卡的本地验证**：普通第 1、2 关，高级第 1、4 关。IDE 4.5.7、运行库 4.33.0.1，393×852 视口；32 次已配对截图与状态的坐标操作，包含横竖裁布、裁错比窗、重铺、同尺寸错图案拒收、四边留日及通关。重新加载后，四枚通关章按位图 `2307` 恢复，已采集日志没有 error 级消息。

这不是一次不中断的测试：两次官方截图请求超时后保留失败记录，在同窗口重新核实状态再续测；未重放游戏动作掩盖失败。借用 AppID 的 **debug 包**用于本轮模拟器取证，不能把结果扩大为真机、完整十二关抖音回归、前后台实机验收或正式发布包验收。

[脱敏回执](../../docs/yx/evidence/sunpatch-douyin/acceptance.json) · [32 次状态变化](../../docs/yx/evidence/sunpatch-douyin/actions.json) · [胶囊避让首屏](../../docs/yx/evidence/sunpatch-douyin/first.png) · [落日拒收](../../docs/yx/evidence/sunpatch-douyin/wrong-motif.png) · [通关](../../docs/yx/evidence/sunpatch-douyin/complete.png) · [重载恢复](../../docs/yx/evidence/sunpatch-douyin/reloaded.png)

复验时先通过官方 CLI `get-project-windows-info` 按工程路径取得真实窗口 ID。Windows Node 与 CLI 路径、窗口 ID 和新的证据目录都显式传入（WSL 示例，变量替换为本机路径；运行中的包须开启 `debug`）：

```sh
python3 -IB scripts/yx/sunpatch-douyin-smoke.py \
  --node "$WINDOWS_NODE" --cli "$WINDOWS_DOUYINIDE_JS" \
  --cwd "$TRUSTED_WINDOWS_MOUNT" --window "$WINDOW_ID" --out "$NEW_EVIDENCE_DIR"
```

脚本只操作指定窗口，不启动上传或远程预览。测试时不要移动、缩放或关闭该窗口；窗口变化后需重新定位并校准，不能复用旧触点坐标。运行中断则保留原证据，不把重新开始的一次输出伪装成完整连续通过。

## 验证

在仓库根目录运行。第一项使用 Node 24；后两项需要已启动的预览服务、Python Playwright 和本机 Chrome，截图输出目录应尚不存在。

```sh
node --test games/sunpatch/test/*.test.mjs
python3 -IB scripts/yx/sunpatch-smoke.py --port 43129 --out /tmp/sunpatch-touch-run
python3 -IB scripts/yx/sunpatch-smoke.py --port 43129 --small --out /tmp/sunpatch-mouse-run
```

本次十二关版 Creator Web Mobile 构建返回成功码 36。Chrome 155 在 390×844 触摸与 360×640 鼠标视口均完成十二题、同尺寸错图案拒收、自由选册、翻册返回保留裁片、第二题裁错后重铺和刷新后读回十二枚通关章。另验证直接只玩第四题不会误报整册完成。十三项测试检查全部固定解法、太阳边缘包含、非法操作、格子覆盖、空存档、异常存储、安全区与胶囊替身；游戏源码通过 Creator 公共 API 类型检查。适配后再次 Web 构建成功并完成两种尺寸的十二题回归，额外通过 Cocos 隐藏／恢复事件模拟验证中断划裁不会落刀（不是抖音真机事件验证）。

首轮 Web 测试预览服务停止响应，导致首屏等待超时；改用稳定的独立后台服务后，两种输入均通过，并对最终构建复测。抖音初次模拟器验证曾因官方工具编译缓存缺失和加载阻塞失败；依赖缓存从本机原始安装包恢复后，新 debug 窗口正常进入游戏。未进行真机、外部玩家或宿主全量回归测试。自动通关证明有解，不代表三档难度已经过玩家体验校准。

[选册实拍](../../docs/yx/evidence/sunpatch-tiers/book.png) · [同尺寸错图案](../../docs/yx/evidence/sunpatch-tiers/wrong-motif.png) · [高级收工](../../docs/yx/evidence/sunpatch-tiers/advanced-complete.png) · [触屏回执](../../docs/yx/evidence/sunpatch-tiers/phone.json) · [鼠标回执](../../docs/yx/evidence/sunpatch-tiers/small.json)

## 更新中文字体

新增中文文案后，使用 Python `fontTools` 和本机合法的 Noto Sans SC 可变字体生成新子集。脚本不下载字体、不覆盖输出，检查后再替换 `assets/resources/SunpatchType.ttf` 并重建；字体声明和完整 OFL 条款会嵌入产物。

```sh
python3 -I scripts/yx/sunpatch-font.py --source /path/to/NotoSansSC-VF.ttf --out /tmp/sunpatch-new.ttf
```
