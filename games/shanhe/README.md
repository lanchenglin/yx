# 山河起业

原创单机村庄经营与帝国征服游戏，Cocos Creator **3.8.8**。从青禾村出发，经营粮木石铁银，招募军队，攻占六州四十二处据点。

- [设计大纲](DESIGN.md)
- [本轮验收与限制](ACCEPTANCE.md)
- [纯规则](assets/Rules.ts) / [原生游戏界面](assets/ShanheGame.ts)

## 本机试玩

本轮最终导出的预览地址：**http://127.0.0.1:43143/**。

服务只绑定本机回环地址，不是互联网发布地址。当前浏览器关闭不影响源码；静态服务停止后可按下文重新启动。不同端口属于不同存档 origin，第一次打开最终链接会是新开局。

## 怎么玩

1. **家园**：默认选中农田，先升级到 2 级，点「推进一日」完成施工；发展伐木场、采石场，积蓄建设资源。
2. **军备**：初始有 12 名乡勇，可招募更多。征兵占用劳力，军队每日消耗粮食，不要一次征满却忘了留出行军粮草。
3. **天下**：先攻击青岚州的竹影寨，沿道路逐步攻克村镇、矿区、关隘和州城。攻下州城后才进入下一州。
4. **治理**：新领土治安为 45%，安抚每次提高最多 25 点；也可逐日自然恢复。治安越高，属地收入越多。
5. **发展**：议事厅 2 级解锁铁矿、弓坊和市场；3 级解锁马厩；4 级解锁攻城工坊。升级粮仓，避免资源溢出或高阶建筑费用超过储量。
6. **征服**：根据战前攻防数字和地形选择稳进、强攻或奇袭；攻城车对城防目标额外有效。占领全部 42 个据点即统一，可继续经营。

### 规则说明

- 12 类固定建筑用地，每类最高 6 级；本版不支持自由摆放。
- 六州分区地图，42 个可征服地点；本版为州域切换，不是连续拖拽缩放地图。
- 四兵种：乡勇、弓手、骑兵、攻城车。战斗按公开攻防与战术确定性结算，并展示短动画及战报，不是实时微操。
- 「推进一日」主动结算；「自动」每 2.5 秒推进一日。暂停、说明/确认/战报窗口、战斗进行中不自动推进日期。
- 失败不是删档：兵败保留家园和领土；粮草不足会有军士离队，保留基础产出以便恢复。
- 每次完成行动后保存到 `shanhe.campaign.v1`。前后台切换自动暂停，无离线收益。
- 存档不可读时保留原文并进入有提示的临时游玩；明确重开前备份原文。备份或写入失败则不丢弃当前进度。浏览器清理站点数据仍会清除本地存档，请勿将它当云存档。
- 本版无账号、联网、广告、内购、音乐或平台 AppID。

## 工程打开与构建

源码在本目录。Windows Creator 应打开本机磁盘独立副本，不能覆盖其他游戏工程。此轮最终副本：`D:\YXGames\Shanhe-005`。所有源码、场景与资源标识属于本项目；Creator 缓存不纳入 Git。

后续修改推荐复制到**新的** Windows 目录，并给每次输出使用新目录。以下从工作树根执行，目录名需更换为未使用值：

```bash
export YX_BUILD_SCRIPT="$(wslpath -w "$PWD/tools/yx/cocos/build-web-mobile.cjs")"
export WSLENV="${WSLENV:+$WSLENV:}YX_BUILD_SCRIPT"
powershell.exe -NoProfile -NonInteractive -Command '
  Set-Location $env:SystemRoot
  & node.exe $env:YX_BUILD_SCRIPT --project "D:\YXGames\Shanhe-005" --creator "D:\CocosEditors\Creator-3.8.8\CocosCreator.exe" --out "D:\YXBuilds\shanhe-web-next-unique"
  exit $LASTEXITCODE
'
```

`result.json` 必须是 `passed`，真实 Creator 退出码为 **36**。静态构建通过之后仍需浏览器实测；历史首轮构建通过却在浏览器中发现组件加载问题，详见验收记录。

只服务导出的 Web 目录，不服务源码或输出父目录。先检查端口空闲，不停其他服务：

```bash
python3 -I -m http.server 43143 --bind 127.0.0.1 \
  --directory /mnt/d/YXBuilds/shanhe-web-005/build/web-mobile
```

## 测试

无需安装整个工作台依赖。下面从工作树根执行：

```bash
GAME="$PWD/games/shanhe"
docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges \
  --mount "type=bind,src=$GAME,dst=/game,readonly" -w /game \
  node:22.19.0-bookworm-slim node --test test/rules.test.mjs
```

浏览器用例只通过触控/鼠标执行游戏行动，快照为只读；异常存档夹具只验证保留与恢复，不用于注入资源或通关。

```bash
FONTCONFIG_FILE="$PWD/tools/yx/playtest/wsl-windows-fonts.conf" \
  /home/lan/projects/bhsp/.venv/bin/python -I \
  games/shanhe/test/browser-smoke.py --port 43143 --out /tmp/shanhe-acceptance-new
```

输出目录必须不存在。使用无凭据 Chrome context，禁止外部网络请求，保留截图和 JSON 回执。上述 Python/字体路径为本机线索，不是项目依赖；在其他机器使用已安装 Playwright 的 Python、Chromium 和合法中文字体。

## 资源与授权

本版地图、地名、建筑和单位图形均为本项目原创程序绘制；没有下载或打包商业游戏截图、Kenney/Azgaar 素材或 Windows 字体。运行时使用系统字体。本机验收截图通过项目现有 fontconfig 使用 Windows 字体，但不将其分发。

开源工具与 Steam 介绍只用于前期结构参考；后续若引入资源，逐项记录来源和许可。无第三方模型调用，无平台上传。本游戏仅在独立游戏分支保存，提交与推送分别授权，不合并到工具基线 `main`。
