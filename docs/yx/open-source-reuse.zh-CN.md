# 开源复用决策：哪些能力值得接入工作台？

**结论：保留三项已接入的能力，不引入新引擎。新增工具只建议先验证一项：在构建机离线用 Syft 给实际交付的镜像生成软件成分清单（SBOM）。** gVisor 是作业隔离的备选运行时，不是现在应合进 Daemon 的库。五个候选均不要求把上游仓库整体合并。

依据是[架构审查](architecture.zh-CN.md)、[20 项路线图](roadmap.zh-CN.md)与[实测记录](README.md)。P1-07/09 已有离线模板、独立 Web 导出和输入断言；P2-11 需要真实工具链，不缺第二个引擎；P3-16 的每人独立实例、P3-18 的队列都不等于逐任务隔离。本报告不把示例能运行算作原创方案生成成功，也不把下述候选视为 P2/P3 验收通过。

## 调研快照（2026-12-01，UTC）

实际查询了 GitHub 公开[仓库搜索：Python 浏览器驱动](https://api.github.com/search/repositories?q=playwright-python+in%3Aname+user%3Amicrosoft)和[仓库搜索：Syft](https://api.github.com/search/repositories?q=syft+in%3Aname+user%3Aanchore)，并用 GitHub 仓库元数据的 `html_url` 核对下表的规范地址。已有依赖按**本地锁**回查，而非追 `main`；新候选按当日公开 release 回查到 commit 与 LICENSE。五仓当日均未归档；发布/提交日期是维护信号，不是长期支持或安全保证。仅查看公开元数据、清单、许可证与官方文档，未拉取源码仓、发行包或镜像，未安装、执行或合并第三方代码；没有向外部服务提供工程内容或凭据。

| 候选（规范仓库） | 实查版本 / 维护信号（UTC） | 决策与成本 |
| --- | --- | --- |
| [OhMyGame Plugins](https://github.com/WhiteTowerAI/ohmygame-plugins) | [cocos-creator-v0.1.1](https://github.com/WhiteTowerAI/ohmygame-plugins/releases/tag/cocos-creator-v0.1.1)，11-24 发布，commit `787b4239e90d` | **现在复用已有**；无需新增依赖，编辑器另算 |
| [OhMyGame Examples](https://github.com/WhiteTowerAI/ohmygame-examples) | 本地锁对应 [9ca81fbb7da9](https://github.com/WhiteTowerAI/ohmygame-examples/commit/9ca81fbb7da947df8e25bcbdd51567e385b30105)，11-26 合并；仓库 11-27 有推送 | **现在复用已有目录**；只作 Web 构建对照，不迁移模板 |
| [Playwright Python](https://github.com/microsoft/playwright-python) | [v1.65.2](https://github.com/microsoft/playwright-python/releases/tag/v1.65.2)，11-14 发布，commit `dcc92ee2bf03`；这是上游快照，不是对本机已装版本的声明 | **现在复用已有测试工具**；低，仅测试环境 |
| [Syft](https://github.com/anchore/syft) | [v1.57.2](https://github.com/anchore/syft/releases/tag/v1.57.2)，11-16 发布，commit `1a72047fd46c`；发行页有 Linux 包、校验清单及签名材料 | **建议小试，排第一**；低，不改镜像和归档格式 |
| [gVisor](https://github.com/gvisor/gvisor) | [release-20261123.2](https://github.com/gvisor/gvisor/releases/tag/release-20261123.2)，11-28 发布，commit `de7dc4736c29`；旧的 `google/gvisor` 地址会重定向 | **当前不要合并**；高，须有独立宿主和运维授权 |

## 五个接点与取舍

**1. Cocos Creator：用已锁的提示插件，不把它当导出器。** [本地预装锁](../../config/preinstalled-plugins.json)中的 `cocos-creator-0.1.1.zip` 与 GitHub Release 资产元数据一致（10,984 字节，SHA-256 `e3ca3b4e587da5265ee55b5dbe0f53d396cab95af6a8dc91febbd03554e300ba`；本次未再下载计算）。[插件 manifest](https://github.com/WhiteTowerAI/ohmygame-plugins/blob/787b4239e90dcb97a1ec488296c1fd3796bf862f/plugins/cocos-creator/.ohmygame-plugin/plugin.json)声明 `ohmygame-api ^2.35.0`，覆盖[宿主 2.38.0](../../src/shared/plugin-manifest.ts)；其贡献是 Skill 和 `play-in-cocos` 提示命令。保留这层项目识别和预览指引；[已有构建入口](../../tools/yx/douyin/douyin.py)仍须调用与工程匹配的真实 Creator，不由 Skill 生成平台包。不再装第二份同 ID 插件，也不向宿主内嵌编辑器。[插件 LICENSE](https://github.com/WhiteTowerAI/ohmygame-plugins/blob/787b4239e90dcb97a1ec488296c1fd3796bf862f/plugins/cocos-creator/LICENSE) 是 Apache-2.0；[图标 NOTICE](https://github.com/WhiteTowerAI/ohmygame-plugins/blob/787b4239e90dcb97a1ec488296c1fd3796bf862f/plugins/cocos-creator/assets/NOTICE.md)注明来源与商标保留。二者都不是 Creator 编辑器的再分发授权。

**2. Circuit Craftsman：取构建对照，不搬游戏。** [本地示例锁](../../resources/examples/catalog.json)已经把 `circuit-craftsman` 接到 [ExampleStore](../../src/daemon/examples.ts)：Play 可取预构建目录，Remix 取源文件。对照[该示例的 package.json](https://github.com/WhiteTowerAI/ohmygame-examples/blob/9ca81fbb7da947df8e25bcbdd51567e385b30105/web-game/circuit-craftsman/package.json)：示例 `1.0.0`，Phaser `3.90.0`、TypeScript、Vite，构建为 `tsc --noEmit && vite build`。它适合回答“含 npm 依赖的 Web 项目导出时是否带齐资源和许可”，而[折光邮局](template.zh-CN.md)继续回答“无安装、离线模板能否独立玩”。不把 Phaser 加到宿主，不将第三方美术标作原创，也不让首次获取远端示例成为离线验收前提。[仓库 LICENSE](https://github.com/WhiteTowerAI/ohmygame-examples/blob/9ca81fbb7da947df8e25bcbdd51567e385b30105/LICENSE) 为 Apache-2.0，但[示例 CREDITS](https://github.com/WhiteTowerAI/ohmygame-examples/blob/9ca81fbb7da947df8e25bcbdd51567e385b30105/web-game/circuit-craftsman/CREDITS.md)另列 Phaser / logic-solver（MIT）、Lucide（ISC）和两个 OFL-1.1 字体。仅复用目录无需复制资产；若再发构建，核实 `dist/licenses/` 中三份代码声明与两份字体声明随包，不用顶层许可证代替。

**3. Playwright：复用现有浏览器证据，不迁移所有测试。** [模板冒烟脚本](../../scripts/yx/template-smoke.py)已用 Python `sync_playwright` 启动带 sandbox 的 Chromium，检查触摸、键盘、计分、重开，并保存截图和错误；[独立导出验收](../../tools/yx/playtest/check.mjs)则用 Node 和 Chrome DevTools Protocol，只接受预先给定的 `tap`/`text` 用例。前者用于模板输入回归，后者继续测生成物；不新装 JS 版测试运行器，不为统一语法重写已有的 15 步验收。收益是复现失败：下次保存证据时可同时记 Python 包版本和浏览器版本。[PyPI 版本元数据](https://pypi.org/pypi/playwright/1.65.2/json)要求 Python ≥3.10；[官方浏览器文档](https://playwright.dev/python/docs/browsers)说明库与浏览器版本配套，系统 Chrome 组合需实测，不能因上游发版就升级。[设备模拟](https://playwright.dev/python/docs/emulation)不等于真机。[Python 绑定 LICENSE](https://github.com/microsoft/playwright-python/blob/dcc92ee2bf036353e3105891929199b445f7047b/LICENSE) 为 Apache-2.0，不覆盖浏览器二进制；不向游戏或 Daemon 镜像分发浏览器。

**4. Syft：补“里面装了什么”，不替换“这个包有没有变”。** [构建镜像](../../Dockerfile)带入系统包和 `node_modules`；[工作流](../../tools/yx/workflow/workflow.py)记录 Web ZIP 与工程 ZIP 的大小和 SHA-256，[ArtifactBuilder](../../src/daemon/publish/archive.ts)负责导出。这些回答的是完整性，不是已安装的软件名、版本和许可。建议只在发行侧运行 `syft` CLI，读取已导出的本地镜像归档，按[官方扫描目标](https://oss.anchore.com/docs/guides/sbom/scan-targets/)与[输出格式](https://oss.anchore.com/docs/guides/sbom/formats/)产生 SPDX JSON 旁件；不引入 Go 库、不挂 Docker socket、不扫描用户卷、不改 `web.zip`。对只有一个 HTML 或压平 JS 的游戏，扫不出包不是“没有第三方依赖”；SBOM 也不是漏洞扫描、法律审查或美术授权。[固定版本 LICENSE](https://github.com/anchore/syft/blob/1a72047fd46c72e0a12ee77e24b23d2316753d08/LICENSE)正文为 Apache-2.0，[COPYRIGHT](https://github.com/anchore/syft/blob/v1.57.2/COPYRIGHT)署名 Anchore；GitHub 该 tag 的 license API 自动识别为 `NOASSERTION`，故以上结论来自文本而非徽章。工具许可不改变被扫描组件的许可。

**5. gVisor：候选是 `runsc`，不是一个自带安全策略的作业系统。** 它在应用与宿主内核间增加用户态内核边界；潜在接点是 P3-17 的**单次作业容器**，不是[实例网关](instances.zh-CN.md)、[队列](queue.zh-CN.md)或默认 Compose runtime。[Docker 集成说明](https://gvisor.dev/docs/user_guide/quick_start/docker/)要求先在宿主注册 runtime、重启 Docker，之后才可按容器选用。[该版本兼容性说明](https://github.com/gvisor/gvisor/blob/de7dc4736c29acb9c3ed24e1a87103993da34954/g3doc/user_guide/compatibility.md)明确 Linux 接口不完整；CPU/内存上限要由宿主 cgroup 限制，不能依赖沙箱内部的 cgroup。不能因此取消非 root、作业专用目录、断网/受控中继、超时回收和无控制面密钥等约束。只有现有作业隔离有明确未满足的需求、且有可重建的独立 Linux worker 时，再对比同一无凭据 fixture 的启动、文件 I/O、资源回收及运行时兼容；不在共享 WSL2 宿主上更换 runtime，不据此开放真实批量生成。[LICENSE](https://github.com/gvisor/gvisor/blob/de7dc4736c29acb9c3ed24e1a87103993da34954/LICENSE) 为 Apache-2.0；若自制运行时发行物，仍需核对其中第三方组件的声明。

## 优先验证：一份离线镜像 SBOM 能否回答实际发行问题？

选择 Syft 而非先试 gVisor，是因为它有两个已知答案可交叉核对，不接触在线 Daemon、不改变工作负载权限，并能独立撤掉。**以下是建议实验，尚未执行；不需要模型、服务账号、外网扫描或任何真实用户产物。**

1. 在授权的隔离构建机上，取一个按当前锁文件构建的**未运行过的 Daemon 镜像归档**。记录镜像 ID、归档 SHA-256、锁文件版本；不用 `docker export` 导出活动容器，不带实例卷。仅使用校验过的固定 Syft 发行物；扫描进程断网、非 root，仅只读挂载该归档，单独给空输出目录，不挂宿主 socket。
2. 按实际格式指定 `docker-archive:` 或 `oci-archive:` 本地输入，输出 `spdx-json`。按[官方配置](https://oss.anchore.com/docs/reference/syft/configuration/)关闭版本检查与远端许可查询；不要让工具把镜像名解释成 registry 请求。保存工具版本、退出码和耗时，不上传清单。用同一份输入再跑一次，对比去重排序后的包名、版本、生态/标识；不要比较含生成时间的整个 JSON 哈希。
3. **验收：**两次均断网成功，输出可解析的 SPDX JSON；至少能对应 [bun.lock](../../bun.lock) 中 `fastify@5.12.6`、`yazl@3.3.1` 两项已装 npm 包，以及一项可从镜像内 Debian 包数据库独立核对的系统包；两次上述包集合一致。归档哈希前后不变，清单关联的是这个镜像而非游戏；许可证未知值保留为未知，由人工处理。若后续采用，只把旁件放进本地发行证据，不成为 Web 试玩的前置条件。
4. **退出：**需要联网、凭据、运行目标代码或 Docker socket 才能扫描，已知包/版本无法对上，或两次包集合不稳定，则不接入发行流程。先记录一个缺项与原因（如目录布局或包元数据缺失），保留现有 SHA-256 和许可声明核对，不因试验失败更换构建器或打包器。
