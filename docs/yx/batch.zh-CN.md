# 小批量生成：一次授权，一份固定计划

[批 CLI](../../tools/yx/batch/batch.py) 为**单台 Linux 主机、单个可信操作者**编排 2–4 个不同项目，每项单独执行[沙箱 job](../../tools/yx/sandbox/job.py)。它不是后台队列：`plan` 只写本地状态，`status` 只读；只有 `run` 加上**准确的批次键和模式授权**才能运行这份计划剩余的项目。旧[生成队列](queue.zh-CN.md)使用共享 Daemon 和固定需求，不作为批执行器，也不从旧库导入作业。

## 可复跑的混合 smoke（Docker；不调用真实模型）

前提：从可信仓库根目录运行 Bash、Python 3.9+ 和本机 Docker，按[沙箱手册](sandbox.zh-CN.md)准备并验证本机可信的 `yx-daemon` 镜像。当前 job 要求宿主真实及有效 UID/GID 均为 1000；使用固定本地 Docker socket，不支持远程 Docker 或以 root 代跑。使用本人的常规 HOME、Docker 服务和持久本地磁盘；不要用另一个 HOME 或临时容器层运行生产批次。`--fixture` 仍真正启动独立沙箱，但使用本地模型替身，不读取模型凭据。

```bash
# 每次新实验才生成新批次键；中断/重启后沿用原键，不运行这两行重新建批。
BATCH="p319-smoke-$(date -u +%Y%m%d%H%M%S)-$$"
B=(python3 -IB tools/yx/batch/batch.py --batch "$BATCH")

"${B[@]}" plan --fixture --concurrency 2 --request-budget 3 \
  --item short 1 180 '做一个点击闸门得分的小游戏' \
  --item lunar 2 180 '做一个收集月露的小游戏'
"${B[@]}" status
rc=0; "${B[@]}" run --authorize-batch "$BATCH" --fixture || rc=$?
printf 'run exit = %s (混合结果预期为 1)\n' "$rc"
"${B[@]}" status
```

当前 fixture 的成功路径需要两次请求：`short` 只有 1 份，预期 `failed`；`lunar` 有 2 份，预期 `exported`，各 `launches=1`。不要只看进程退出码：从 `status.items` 分别核对结果、`requests`（预留）和 `used`（回执计数）。证据在 `$HOME/.yx-batches/$BATCH/fixture/runs/{short,lunar}/`；成功项应有 `result.json`、`web.zip`、`project.zip`。重新执行同一条 `run` 不会重发这两项；终态混合仍返回 1。**正例**：另建新 fixture 批，将两项都分配 2 份，`--request-budget 4`，待两项均 `exported` 时 `run` 返回 0。这里的「成功」指可信 job 正常退出、确认清理、产物与回执相符，不证明游戏可玩、账单或发布通过。

## 计划、资源和授权边界

| 项目 | 约束 |
| --- | --- |
| 命名和输入 | `--batch` 和项目键为 1–40 个小写 ASCII 字母、数字、`_`、`-`，首位字母或数字。每个 `--item KEY REQUESTS SECONDS 'BRIEF'` 表示一个单独项目；项目键和 brief 都不能重复。brief 是无首尾空白、无控制字符的单行 UTF-8 纯文本，1–2048 字节。它不解析成命令或文件引用。只用可出现在进程参数、shell history、私有证据和模型输入里的**非敏感**文字。 |
| 并发 | 单批 2–4 项；两种模式默认并发 1，显式 `--concurrency 2` 才能并发两项，不能再高。同一 HOME 的所有批次共用执行锁，一次仅一个 runner 在投递；沙箱 job 继承同一把锁。不要绕过 runner 直接启动 job、另用用户/HOME 或复制活动库。不是跨主机或多用户配额系统。 |
| 硬请求预算 | `--request-budget` 必填，等于**各项固定份额之和**（每项 1–8，合计至多 32）。每个 job 的 `--max-requests` 只能取本项份额，由它的沙箱中继实际截断模型请求。失败、未用完、回执丢失都不把份额借给别人；没有「再试一次」的额外预算。`used=null` 表示无可信计数，**不等于 0**；`launches` 是越过本地启动边界次数，不是模型请求数。 |
| 时间 | 每项必须显式给出 `--timeout` 对应的 10–600 秒（沙箱创建/运行），另有有限清理时间。父进程从启动起在该值 + 30 秒仍未退出时触发看门狗，要求本地 job 退出，最多再等两次各 2 秒。看门狗不是远端撤销；现场可能遗留容器或费用，标记 `needs_review`。没有可无限延长的租约。 |
| 金额 | **请求数上限不是金额、token 或供应商计费上限。** `used` 也不是提供方独立账单。若必须保证不超过指定金额，开跑前须由操作者在提供方设置并核实实际生效的硬货币限额（包括其他使用者/在途用量），留存凭据；做不到就不要授权真实批次。CLI 不收美元预算、不按单价猜最大费用、不自动对账。见[用量与账单](billing.zh-CN.md)。 |

`plan --fixture` 与 `plan --real` 二选一，前者运行需 `run --fixture`，后者运行需 `run --allow-model-call`。创建即固定：同键再次 `plan` 一律拒绝，即便模式不同。新目录是 `$HOME/.yx-batches/批次键/`，其中 `batch.sqlite3` 记录计划/控制/每项状态和时间；`fixture/` 或 `model/` 只建其中一个，各自下设 `briefs/项目键.txt`、`runs/项目键/`。目录仅本人可访问；已存在的输出（包括链接）不会覆盖或复用。不提供 shell、脚本、文件路径、API 地址、容器参数、任意环境变量或输出目录的命令行入口。即使 brief 内出现 `$()`、URL、路径，也只是交给沙箱的文本，不是宿主指令。

**反例**（仅说明，不执行）：计划 `--request-budget 2` 却写两项各 2 份、`--concurrency 3`、同一项目键重复、缺少某项 wall time、`--batch ../x`、`--brief-file /path`、`--docker-host ...` 均不合法。`run --authorize-batch 另一个键 --allow-model-call` 或把 fixture 批改作真实也会在启动前拒绝。变更 brief、份额或模式必须另作有独立目的的计划，不要借此绕过待核对项。

### 真实运行须单独授权（可能产生费用）

先按[沙箱手册](sandbox.zh-CN.md)完成宿主配置、镜像、隔离和固定模型验证；若需金额上限先落实上表提供方硬限额。**不要在未授权的主机上执行最后一行。**

```bash
REAL=p319-approved-001            # 新的非敏感批次键，不得占用已有计划
R=(python3 -IB tools/yx/batch/batch.py --batch "$REAL")
"${R[@]}" plan --real --request-budget 8 \
  --item grove 4 180 '做一个在果园收集苹果并计分的小游戏' \
  --item tide  4 180 '做一个躲开潮汐并显示生存时间的小游戏'
"${R[@]}" status                 # 核对 mode=model、concurrency=1、两项及各自份额/时间
# 只由确认这整批范围/费用的操作者在配置好的私有环境中执行：
"${R[@]}" run --authorize-batch "$REAL" --allow-model-call
```

每次 `run` 的授权仅对这个批次、当前 runner、仍 `pending` 的项有效。无自动启动/定时消费/失败重投。子进程调用固定的 `python3 -IB tools/yx/sandbox/job.py --out NEW_DIR --brief-file FILE --timeout SECONDS --max-requests N` 和对应模式参数，不经 shell。CLI 只向宿主 job 传固定 PATH、语言、操作者 HOME，真实模式另传宿主已有的 `ANTHROPIC_BASE_URL` 及 `ANTHROPIC_AUTH_TOKEN`（或 `ANTHROPIC_API_KEY`）。凭据不进入批状态、命令参数或 fixture 环境；不复制 `.env`、Docker 目标变量、通用代理或子进程 stdout/stderr。如何约束转发、凭据与容器的隔离属于 job，不应另接共享 Daemon 来「补跑」。

## 暂停、停止、崩溃与证据核对

```bash
"${B[@]}" pause     # 与认领串行：提交后不再认领；已过启动边界的项排空
"${B[@]}" status
# 决定继续才重新授权；只投递仍 pending 的项，不执行失败项
"${B[@]}" run --authorize-batch "$BATCH" --fixture
# 或永久停止；不会退款，也不会强杀已启动的沙箱
"${B[@]}" stop
```

`pause` 可恢复，`stop` 不可逆（将 `pending` 转 `cancelled`）。两者均不打断已经过启动边界的 job，让它在自身 wall time 内完成或由沙箱回收。活跃 runner 的 Ctrl-C/SIGTERM 请求暂停并排空；紧急撤销远端权限须在提供方处理，而不是假定杀死本地进程能撤销已发请求。`run` 退出码只在整批全部 `exported` 时为 0；部分失败、不确定、暂停未完成、已停止或拒绝授权都是非零，用 `status` 区分。

| 项状态 | 含义/动作 |
| --- | --- |
| `pending` | 尚未越界。只有新一轮准确授权后才能启动。 |
| `running` | SQLite FULL 同步事务已提交启动标记，然后才可能 `Popen`；哪怕恰好在两者之间掉电，也不能当作未发。 |
| `exported` | 正常退出；回执的模式、模型、输入摘要、请求份额/计数与清理确认一致，两份 ZIP 大小及 SHA-256 校验通过。不解压、不执行游戏。 |
| `failed` | 非零退出且 job 回执报告失败、确认清理，输入、模式、计数匹配。仍可能已计费；同项不重试，其他项按各自份额运行。 |
| `needs_review` | 崩溃/逾期，输出冲突，回执缺失、不一致或未确认清理等。封存本项，不因文件、PID 或超时猜测能重投。其他项目有独立沙箱、目录和预算，不从封存项借用份额。 |
| `cancelled` / `closed_reviewed` | 启动前永久停止 / 操作者核对后关闭不确定项。均不能重发，后者不把结果改成成功，也不回填金额。 |

**失联/重启：**

1. 沿用原 HOME、批次键与磁盘。先 `status`。若留有 `running`，新 `run` 会拒绝，不会自动恢复。runner 被强杀后子 job 可能仍活着并持有全局执行锁，此时 `recover`/其他 `run` 均拒绝；先确认宿主 job、容器和中继状态，让有界清理结束。不要删锁或仅凭旧 PID 杀进程。
2. 确认可以取得锁后执行 `"${B[@]}" recover`。它只把残留 `running` 转 `needs_review`，并暂停未停批次，**绝不启动、重放或按残余结果推断成功**。不确定的一项即使从未真正启动，也保持封存。独立 `pending` 项需要继续时另行授权。
3. 对照私有 `runs/项目键/result.json`（若存在）、项目键、开始/结束时间、`briefSha256`、`mode`、`requestsUsed/maxRequests`、`cleanupConfirmed`、产物哈希、宿主 Docker 残留以及提供方记录/账单。没有回执不是「未扣费」。必要时按沙箱手册清理并确认远端状态；无法确认就保留 `needs_review`。留存人工依据后可 `"${B[@]}" resolve 项目键 --ack-checked`，仅转 `closed_reviewed`。

本保证限于**未被回滚/篡改的同一私有本地库和这一条执行链**，不是提供方「恰好一次」。要求支持 `flock`、SQLite 事务和同步落盘的本地文件系统。不要放 NFS/同步盘，不要恢复旧库后直接开跑、复制活动批次另跑、手改 SQLite、复用目录或从私有证据中加载脚本。备份须在所有相关进程结束后连同状态、brief 和产物一起做；版本不明/损坏/半初始化就停下核对，不初始化覆盖。

## 离线回归（不需 Docker 或凭据）

```bash
python3 -IB -m unittest discover -s tools/yx/batch -p 'test_*.py' -v
```

[测试](../../tools/yx/batch/test_batch.py)在临时 HOME 和临时仓库拷贝中用**实际子进程**替换唯一固定的 job 文件，没有用于更换执行器的产品开关。检查双并发与跨批互斥、真实模式默认串行、预算分配和参数/环境白名单、单项失败后继续、超时/不一致回执、暂停/停止、`Popen` 前的持久化窗口、强杀 runner 后存活 job 的锁与重启不重发。所谓真实模式测试仅验证 opt-in 和参数：不会访问提供方、运行 Docker 或产生账单，不可替代上面的 Docker fixture smoke 或真实账单核对。

## 一条命令复验隔离与不重放（无模型费用）

在已构建本地 `yx-daemon` 镜像的 Linux 主机，运行 `python3 -IB tools/yx/batch/smoke.py --evidence /tmp/yx-mixed-check-01`（选尚不存在的目录）。该脚本启动真实 Docker/Daemon，只有模型 SSE 是已标记的 fixture；验证 1 份额项目失败、2 份额兄弟项目独立导出、清理标记和第二次运行不重复执行。它不读取用户工作台或模型凭据，不扫描日常批次。
