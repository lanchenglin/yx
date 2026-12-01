# P3-17：一次性 Agent 作业沙箱

`tools/yx/sandbox/job.py` 是**可信 Linux 宿主的进程接口**，不是工作台 HTTP 服务。它每次启动一个本机 Docker 容器，运行该容器自己的 Daemon、工程、会话、构建与导出；不连接日常 Compose 工作台。容器能看到的唯一宿主服务是本作业的受限模型中继，不能自行选择上游 URL、凭据或模型。**退出 0 只表示两个导出包已通过宿主校验且作业已清理，不代表游戏可玩或账单已核对。**

## 无费用运行

前提：可信本机 Docker Engine（`/var/run/docker.sock`）、`/usr/bin/docker`、有资源控制的 Linux/cgroup，以及用本仓库 `Dockerfile` 构建且**已经存在于本机**的可信 `yx-daemon` 镜像。宿主进程用 UID:GID `1000:1000`（与镜像中的 `node` 一致），不能用 root 代跑。不支持远程 Docker context、用户命名空间重映射或让 socket 对所有用户开放来解决权限问题。不要给不可信用户 Docker 权限；Docker 管理员本身在信任边界内。

```sh
work=$(mktemp -d)
python3 -IB tools/yx/sandbox/job.py \
  --out "$work/run-01" --brief-file tools/yx/workflow/echo-gates.txt \
  --timeout 90 --max-requests 2 --fixture
```

- `--fixture` 使用离线协议替身，不访问提供方、不需要凭据；仍运行真实 Daemon 和导出链。未指定模式、同时指定两个模式、缩写参数均拒绝。切勿把 fixture 成功记为真实模型质量、计费或试玩证据。
- `--allow-model-call` 是**单次**可产生费用的显式同意。仅在受信任的宿主预设中继的提供方地址和凭据；不要把 key 写到 brief、参数、镜像、日志或输出目录。relay 只接受约定模型 `gpt-6.2-astra` 的受限流式请求，按准入计数，不因上游失败返还次数。已发起的远端操作不能靠本地 kill 撤销，`requestsUsed` 不是账单金额。无模式降级、工作流修复轮次或宿主失败重试。
- `--timeout` 为 10–600 整秒，涵盖创建、运行和正常导出；`--max-requests` 为 1–8。fixture 的工具写入和随后收尾通常需两次；给 1 可验证额度耗尽时作业失败。预算是调用次数，不是 token 或货币上限。取消/超时后另留至多 8 秒做 Docker 回收确认，批调用方宜使用 `timeout + 30s` 的外层兜底。
- `--brief-file` 是**作者已脱敏**的非空普通 UTF-8 文件（最多 65536 字节）。不跟随末级链接；只复制这一份原字节，控制字符、常见凭据格式以及与已知宿主凭据相同的字串会被拒绝。检测不是通用 DLP，不能判断任意自然语言中的个人信息或未标记的秘密。文件所在目录及其他输入不挂载。
- `--out` 的父目录须已存在且可信，不能经链接或可由其他用户替换的祖先路径。输出目录必须不存在，新建模式 `0700`；即使已有空目录也拒绝。ZIP/收据均 `0600`。不要把输出放进工作台的静态资源目录、其他作业、工具目录或游戏源码中。

## 隔离与回收

1. 仅在固定本地 socket 上查询 `yx-daemon`，校验镜像 ID、无匿名 VOLUME 和镜像环境变量名，再用不可变 `sha256:…` ID 与 `--pull=never` 启动。Docker CLI 用本作业的空配置目录和最小环境，不继承用户代理、context 或模型 key。可信镜像前提**不**等于对任意同名镜像的内容审计。
2. 每作业随机容器名，`--network=none`（仅本容器 loopback）、`--ipc=none`、只读根、`1000:1000`、`no-new-privileges`、丢弃全部 capability。限制 1 CPU、768 MiB 内存（不另给 swap）、128 个 PID、1024 个打开文件、不生成 core。容器的游戏、Daemon 配置、工程、构建和中间包均在 `/tmp` 的 256 MiB `nosuid,nodev,noexec` tmpfs。无 Docker socket、端口映射、工作台卷、宿主家目录、整个仓库或可写宿主挂载。
3. **四个**非递归只读 bind：固定入口 `/yx-tools/entry.py`，按现有文件白名单检查的 `/yx-tools/workflow`，独立 `/yx-input/brief.txt`，以及仅该作业的 `/yx-relay/model.sock`。宿主私有临时目录 `0700`，socket `0600`，不挂中继目录；容器可以连接 socket，不能更改宿主文件。它不是通用 HTTP/CONNECT 代理。模型可见范围仍包括作业发送的 brief、工具输入和响应，不能依赖网络隔离保护已经交给模型的内容。
4. 工作目录 `/opt/yx`。PID 1 是可信 `/usr/bin/timeout --signal=KILL`，其子进程固定为 `python3 -I -B /yx-tools/entry.py`。`--restart=no --rm --log-driver=none`；产物仅走限长 stdout 管道，stderr 不对外。宿主有独立单调时钟；SIGTERM/SIGINT、超时、输出超限、非零退出均经 `finally` 按**本作业随机名**强制清理，向 Engine 核查无此容器，退出中继上下文。不扫描或删除其他容器。
5. 宿主进程若被 SIGKILL，进程内中继随之消失；已启动容器仍有 PID 1 的独立时限与 Engine 自动删除。Docker 服务不可用、宿主强制掉电、在 create 中断等不能可靠确认回收时，**不是成功**，不得盲目重发。可能有私有的临时 brief、无监听者的 socket 文件或局部输出；由可信操作人核对，勿按前缀批量删除。Docker 隔离非虚拟机，不防恶意宿主、同 UID 或 Docker 管理员。

## 宿主签收规则

stdout 最大 12 MiB，仅接受 schema 1 的平面 `{schema,web,project}`，两包均须为严格、规范 base64，各自 ZIP 原字节不超过 4 MiB。至少一次**宿主 relay** 计数、容器退出 0、清理确认及下列校验缺一不可；不信任容器自报哈希、身份、计数或成功标志。

- 只接受适配当前游戏导出的单卷 ZIP32（stored/DEFLATE），每包至多 1024 条目，单条目至多 16 MiB、实际总展开至多 32 MiB。检查中央目录和连续本地记录、文件名/类型/大小/CRC、数据描述符、实际解压长度和压缩流终点；不接受前后拼接、加密、扩展字段、路径穿越、重复/大小写冲突、设备、符号链接或可执行权限。
- 路径与普通 Web 静态资产/项目源码后缀采用白名单；拒绝宿主脚本、原生可执行文件名和未知格式。Web 需要根目录的非空 UTF-8 `index.html` 及 HTML 标记，工程需要 `.ohmygame/settings.json`（版本 1、类型 `web-game`）及项目文件。**校验只读取有界字节，不解包到宿主磁盘，不执行构建、包脚本、浏览器或产物。** 即使签收，HTML/JS/SVG 等仍是不可信活动内容；不能把私有输出直接托管或在控制面 origin 打开。
- 成功文件仅 `web.zip`、`project.zip`、最后发布的 `result.json`。收据含 `schema:1`、`status:exported|failed`、`mode:fixture|model`、固定 `model`、`briefSha256`、`maxRequests`、`requestsUsed`、`cleanupConfirmed` 及 `artifacts.{web,project}.{bytes,sha256}`。失败尽可能只留短收据、固定 `error` 类别、宿主 `failureStage` 与空 `artifacts`，无 prompt、上游响应、标准错误或环境值。输入未通过时 `briefSha256` 可为空。
- 调用方同时检查进程退出码、收据字段、输入哈希、请求范围、清理标记，并对两个 ZIP 重新计算长度与 SHA-256。如目录已存在、进程硬崩溃、收据丢失或不一致，一律停下复核；不能只看目录名、`status` 或单个 ZIP，也不能自动再次付费。批量约束见[批量作业](batch.zh-CN.md)。

## 验证

```sh
python3 -IB tools/yx/sandbox/test_job.py -v
YX_JOB_DOCKER_TEST=1 python3 -IB tools/yx/sandbox/test_job_docker.py -v
```

第一组不依赖 Docker，覆盖签收、伪造长度/CRC、路径、非普通条目、收据脱敏、覆盖拒绝及输出超限。第二组**使用真实本机镜像但不调用模型**，在固定入口位置挂测试探针，检查不可读的宿主相邻文件、无 key/宿主 socket、只读挂载、UID、网络和实际 cgroup；同时验证 SIGTERM 后的失败签收与中继 socket 清理、运行超时、stdout 泛滥、强杀宿主后的独立容器超时与回收。它是隔离层实测，不能替代上面通过生产入口的 fixture 全链签收。
