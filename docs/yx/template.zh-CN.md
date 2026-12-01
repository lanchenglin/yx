# 折光邮局：离线单指 2D 模板

**入口：**在源码工作台首页「从模板开始」选择 **Foldpost · 折光邮局**。Play 打开样板，Remix 创建一个可编辑的 `web-game`，不是对样板的引用。模板 ID 为 `yx-foldpost-v1`，版本 `1.0.0`。

## 玩法与修改

每班印五封信。手指在左页定位印模，右页显示关于书脊对称的印迹；抬手印一次。印迹中心离收件章中心不超过 8 个纸面单位得 2 分，不超过 19 得 1 分，其余得 0 分。右页不能落印，取消手势不消耗信件。第五封后锁定分数，**New shift** 将位置、信件和分数一并复原。在桌面也可用鼠标，或 Tab 聚焦纸面、方向键移动、空格落印。

[模板目录](../../resources/examples/yx-templates/foldpost/files/)就是可独立运行的静态 Web 产物，没有安装步骤、构建脚本、远程字体、分析 SDK 或存档。`index.html` 定义双页和图形；`paper.css` 控制纸色、布局；`post.js` 的 `letters` 是固定的五个收件章位置（纸面为 360 × 244），`printLetter` 决定计分。修改 Remix 工作区内的文件，不改模板目录。图形、印模、布局和文案为本模板原创；封面截自该游戏。源码与美术均按 [Apache-2.0](../../resources/examples/yx-templates/foldpost/files/LICENSE) 提供，无第三方游戏素材。

**构建 / 导出：**无需编译；可从 Remix 项目导出 Web 构建（`POST /projects/:id/build`），解压后对 `index.html` 所在目录起静态服务。这不是包含宿主设置的项目归档（`/export`）。若只想手工预览仓内版本，在仓库根目录执行以下命令，使用终端打印的本机端口：

```bash
python3 -m http.server 0 --bind 127.0.0.1 --directory resources/examples/yx-templates/foldpost/files
```

## Play、Remix 与外部示例的边界

- [外部 v2 锁](../../resources/examples/catalog.json)只描述锁定仓库及完整 commit、条目、封面。Play 有 `play` 时用静态构建，否则用 `files`；Remix 总用 `files`。开发环境可复用**仓库与提交均匹配**的 `.runtime/examples` v1 准备件，否则按该提交的清单和 SHA-256 下载、校验并缓存对应 ZIP。
- `prepare:examples` 检出外部 pin，生成完整 v1；`build:example-downloads` 要求准备件与 v2 的来源、记录及封面一致。**不要**向 v2 锁塞本地条目，也不要把外部示例改成 v1。更新外部目录时只替换其锁及对应封面，保留独立的 `yx-templates/`。
- [本地 v1 目录](../../resources/examples/yx-templates/catalog.local.json)的 `source` 是本地发行标记，不是 Git 下载地址。每个源的路径只相对于自己的目录解析；[ExampleStore](../../src/daemon/examples.ts)合并首页列表，不合并发布清单。重名时外部 ID 优先。缺少本地目录时不显示该卡片，外部示例照常工作。本地模板的 Play 与 Remix 使用同一份静态源，不需要访问更新服务。
- 上游桌面安装包的过滤规则仍只复制外部 `catalog.json` 与一级封面，**不包含本地模板**。部署源码版应带上完整 `resources/examples/`。Play 地址位于 Daemon 所在网络命名空间的回环端口；若容器网关不转发游戏端口或禁止 iframe，不能用首页嵌入试玩，改用 Remix 后导出 Web 包并在独立静态服务试玩。不要为此开放宿主 API 或关闭网关隔离。

## 分开验证宿主和游戏

1. **宿主测试**（先按仓库的冻结锁准备依赖）：`bun run test test/examples.test.ts test/desktop-runtime-packaging.test.ts`。检查列表、封面、本地 Play 的相对资源、两个 Remix 初始文件、修改 A 后 B 与源模板不变；覆盖外部 pin、缓存、损坏下载重试和桌面文件过滤。
2. **真实浏览器**：需要 Python 的 `playwright` 包及可正常启用 sandbox 的 Chromium/Chrome。可使用已有本地 Python 环境和系统 Chrome，不需下载 Playwright 浏览器，不需安装游戏依赖。`CHROME_PATH` 可指定浏览器路径。对仓内模板或**解压的 Web 包**运行：

   ```bash
   python3 -I scripts/yx/template-smoke.py
   python3 -I scripts/yx/template-smoke.py --root /path/to/unzipped-game
   ```

   驱动创建独立临时目录和回环服务，仅提供页面、脚本及样式。390 × 740 触摸视口内通过 Chromium 输入管线拖动、取消、加第二根手指、抬起；通过可见 SVG 与文本断言，不调用计分函数。固定五封输入应得 `2 + 1 + 0 + 2 + 2 = 7`，结算后再点分数不变；重开必须与首帧状态相同，且能再次得分。另测键盘。HTTP、页面异常、控制台错误均使运行失败。

3. 每次运行打印独立证据目录，内含 `first.png`、`complete.png` 和 `result.json`（浏览器版本、文件哈希、逐步断言状态及错误）；失败时保留最先失败的步骤或异常及可取得的截图，并以非零退出。先保留首次失败，再修改；同一用例最多修复两轮，仍失败则交人工，不放宽分数或靠重试消掉失败。

这是模板、Remix 和独立 Web 产物的验证，不代表模型端到端生成、Electron 自动试玩或抖音真机验收。
