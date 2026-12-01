# Linux 单用户工作台（P0-03）

本机浏览器访问 `http://127.0.0.1:43120/`，不需要 Electron、产品账号或模型密钥就能创建空白项目。只发布工作台网关；**不要把这个入口转发到公网、局域网或共享主机的其他用户**。它是可信操作者的开发环境，不是多租户服务或不可信构建任务的沙箱。

## 空卷冷启动

需要 Linux Docker Engine（推荐 28+，旧版本回环发布有同二层网络可达的历史问题）、Compose v2（支持 `up --wait`）、可用的回环端口，以及构建时下载依赖的网络。无需宿主 Node、Bun 或 `node_modules`。在仓库根目录执行，选择自己的 project 名，此后保持不变：

```bash
export COMPOSE_PROJECT_NAME=yx-local
export YX_PORT=43120               # 有冲突就换空闲端口；不是监听 IP
# 若此 project 名已被使用，请先核实卷的归属，不要删卷来获得“空卷”。
docker compose config --quiet
docker compose build
docker compose up --no-build -d --wait --wait-timeout 240
docker compose ps -a
docker compose exec -T gateway cat /run/yx-access/password; printf '\n'
```

浏览器打开 `http://127.0.0.1:43120/`（换端口时同步修改 URL；不要改为 `localhost`），HTTP Basic 用户名为 `yx`，密码是最后一条命令显示的随机值。请只在私人终端查看，不要带进 URL、日志或截图。`credentials` 正常状态为 `Exited (0)`，另外两个服务应为 `healthy`。初次向导可跳过模型连接，在首页选择 **Web Game → Blank project**；不要把右上角的产品登录与网关登录混为一谈。没有账号和模型时，不承诺云发布或智能生成。

构建跟随锁定的 Node 22.19.0、Bun 1.4.5、`bun install --frozen-lockfile`、host/renderer 构建及上游 `prepare-preinstalled-plugins` 的签名、大小和摘要校验。首次构建不是离线构建，失败应保留具体包、版本和错误，不要换成 latest、忽略校验或伪造成功的插件索引。若本机为构建配置了临时代理，仅在构建命令使用 `docker compose build --build-arg HTTP_PROXY --build-arg HTTPS_PROXY`（取当前 shell 已设置的值）；不需要改仓库或传给运行容器。基础镜像拉取使用 Docker 自身的网络配置。

## 网络、凭据与数据边界

| 边界 | 默认行为 |
| --- | --- |
| 浏览器 → 网关 | 仅 IPv4 回环发布；校验精确 `Host`。工作台、静态文件、所有 API 均需 Basic；拒绝异源和跨站请求。POST/PUT/PATCH/DELETE 必须带精确 `Origin: http://127.0.0.1:端口`。没有 CORS 通配或可信转发头。 |
| 网关 → Daemon | 固定 Compose 服务 `daemon:43110`，去掉 `/api` 前缀；网关用独立 bearer 替换入站 Authorization，不转发 cookies，也不向浏览器暴露 bearer。SSE 即时透传，断开时销毁上游连接；保留工作区版本头。Daemon 在 project 自有 bridge 上，无宿主发布端口；bridge 不是出站防火墙。 |
| 游戏和插件页面 | 只托管编译好的工作台入口和它的静态资源。不托管工作区、示例游戏、web-game-host、插件页面或任意 URL，不转发 WS。CSP 禁止 iframe；拒绝用于导航、脚本或 frame 的 API 请求，API 响应只允许数据、归档和限定的媒体类型，禁嗅探并加 sandbox。API 下 SVG 也拒绝；依赖这些素材的缩略图可能缺失。没有把握的可执行内容宁可不显示。 |
| 容器 | 根文件系统只读，无特权模式、主机网络、源码/宿主家目录挂载或 Docker socket。无网络的一次性任务在 `access` 卷生成两份独立随机数。Daemon 启动壳仅为打开 token 及降权而有 SETUID/SETGID，通过管道交给非 root Node（UID/GID 1000，无有效 capabilities），Daemon 及子进程无权重读凭据卷。网关 UID 1001 仅读此卷，无项目数据卷。 |
| 持久化 | `data` 卷挂在 `/var/lib/yx`；默认工作区、工程登记、已写盘的会话、设置及 `profile/pi-agent` 都在这里。请用默认项目位置；改到 `/tmp` 等目录不在保障内。浏览器自身偏好仍随浏览器 profile。不共享此卷启动多个 Daemon。`access` 独立于数据卷，正常重建不改变网关密码。 |

**限制：** 动态预览、插件 frame、Play 与桌面 IPC 不是本次部署的试玩入口；容器回环 URL 不等于宿主回环 URL。要试玩请只将导出的可公开静态游戏文件放在**独立 origin**，使用独立浏览器配置，不复制任何工作台凭据、配置或会话；不要解除工作台 frame 限制。Agent、插件及构建代码与 Daemon 共享数据卷上的用户权限，可能读取模型配置，因此只能运行信任的项目；不要把此方案解释为作业级隔离。

## 重建、备份、排障

- 保持 project 名和卷不变，`docker compose down`，再 `docker compose up -d --wait`。更新源码后先 `docker compose build`。**不要使用 `down -v`**，除非明确要删除该实例的项目、设置和全部入口凭据。
- 备份前 `docker compose stop`，用受控工具冷备本 project 的 `data` 卷并保留属主和权限；恢复到相同挂载点的空卷后再启动。`access` 另作机密保管；不用旧入口密码时可在停止并 `down` 后只删除本 project 的 `access` 卷，重新 `up` 会生成两份新凭据。不要发布备份、`docker inspect` 的原始输出或整卷内容。
- 健康异常查 `docker compose ps -a`、`docker compose logs --tail 50 credentials daemon gateway`。Daemon 健康探针故意不带 token，`/health` 返回 401 是预期；**网关**健康探针走完整鉴权并要求 200。浏览器 401 先核对密码；403 先核对数字回环 Host、写入 Origin、请求的内容是否受限。不要通过开放 Daemon 端口或关闭鉴权来解决。

## 可重复验收（不开模型）

```bash
# Python 3 标准库；自动生成唯一 project 和空闲回环端口，不触碰上面的日常实例。
python3 -I deploy/yx/smoke.py > /tmp/yx-compose-evidence.json
```

脚本构建并从空卷 `up`，检查网关与 Daemon 的鉴权、宿主发布映射、UID、同源写入与不可执行内容边界；经网关创建具名工程和工作区文件，写入 onboarding 设置，订阅含工程 ID 的 `activity` SSE。随后 `down`（保留卷）并 `up`，确认容器 ID 已变，按原工程 ID 读回名称、文件和设置，导出 ZIP 并核验其成员。JSON 记录镜像 ID、工程 ID、ZIP 字节数和 SHA-256，不记录密码；最后仅删除自己的临时项目、卷和镜像。若被强杀，按 stderr 的随机 project 名检查残留，再决定是否删除。该归档是工程备份，不是游戏构建成功的证据。

上游将**没有发过消息的空会话**暂存在内存，下次启动未必存在；smoke 报告实测的 `unsent_draft_restored`，不以创建会话的 201 声称已有持久化消息。此测试不调用模型，也不证明生成、计费、插件工具或游戏运行。

### 本次验证记录（2026-12-01，Linux/amd64）

Docker Engine 29.1.3、Compose 2.40.3：实际运行 `config`、`build`、`up --wait`；冻结依赖和 19 个锁定预装插件均获取并通过上游准备流程，没有跳过或替换包。独立脚本从零项目列表开始，收到 SSE 后删除并重建容器。工程 `3c40568e-f236-4ea5-849d-efdafaa75978`、`persistence-marker.txt` 与 `skipped/connect` 设置读回一致；工程归档 815 字节，SHA-256 `6d2773bb45bcf40d07cfbd3dcfbd334db3c4ab5667979053b72436ef156e6c6e`（单次证据，不是固定期望值）。网关未授权 401、带凭据但异源/缺 Origin 的写入 403、直接从 bridge 不带 token 请求 Daemon 401。核对了回环端口映射，未另用第二台局域网主机探测。

在另一独立实例上，用带 sandbox 的 Chrome 155.0.8059.39 和全新浏览器配置实际打开欢迎页，跳过模型连接，点击 Web Game → Blank project，观察到创建请求 201 并进入带有 New conversation、Game 和 Canvas 的项目编辑页。空工程无封面，封面 GET 为 404。没有调用模型，也没有把预览空态算作可玩的游戏。

## 单独试玩已验收的《回声闸门》

可选 `showcase` profile 只展示仓内固化的 Astra 生成结果（不是每个工程的动态预览）。从仓库根运行 `docker compose --profile showcase up -d --no-deps --wait echo-gates`，打开 `http://127.0.0.1:43121/`；可通过 `YX_SHOWCASE_PORT` 更换端口。该服务在单独的 Docker 网络，只读挂入一个已审核的 HTML 和固定静态服务脚本，没有工作台凭据、项目卷、网关路由或其他游戏文件。只处理该页的 GET/HEAD，不接受上传或 API。停止试玩用 `docker compose --profile showcase stop echo-gates`，不会停编辑器。
