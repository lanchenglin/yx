# 本地生成队列：一项任务，一次授权

[队列 CLI](../../tools/yx/queue/local_queue.py)给**单个可信操作者、单台 Linux 主机上的一个 Compose 实例**保存待办和执行结果。入队不联网。只有 `worker 作业键 --allow-model-call` 能启动[已有 workflow](generation.zh-CN.md) 的 `generate`，且只处理指定的一项，随后退出。不启动新 Agent，没有轮询消费、批量运行、HTTP 服务、自动修复或发布。

**核心保证是同库同键至多启动一次可能产生远端动作的 workflow，不是远端「恰好一次」或账单承诺。** 即使这意味着漏做一项，也不会在丢失回执后再发一次。宿主一个 turn 可有多次模型/工具调用。

需要每项自己的一次性 Daemon、断网构建或有限额并行时，使用独立的[小批量运行器](batch.zh-CN.md)及[逐作业沙箱](sandbox.zh-CN.md)。不要把本页单项队列开多个 worker 指向同一工作台来模拟隔离。

## 建库、入队与查询（不调用模型）

需要 Python 3.9+ 标准库、支持 SQLite 事务和 `flock` 的本地 Linux 文件系统。使用操作人私有、持久、位于生成工程和 Git 以外的目录；父目录须已存在且可信。不要放在 NFS、共享同步盘或容器临时层。每个实例约定**唯一状态目录**；不要对同一实例另起一个库或同时直接运行 workflow，锁不能约束库外操作。

从仓库根目录用 Bash 执行。先从自己的工作台确认端口、实际 **provider ID**（不是显示名）与可见模型；以下配置固定到 `http://127.0.0.1:端口/api`，不支持自定义主机、路径或直连 Daemon。当前窄配置只用 `gpt-6.2-astra`、workflow 自带的「回声闸门」需求与空白 Web 模板。

```bash
Q=(python3 -I -B tools/yx/queue/local_queue.py --state-dir "$HOME/.yx-generation-queue")
PROVIDER='custom-替换为实际ID'
"${Q[@]}" init --provider "$PROVIDER" --port 43120  # 仅首次；目录必须尚不存在
"${Q[@]}" enqueue echo-001 --variant v1
"${Q[@]}" status echo-001
"${Q[@]}" status  # 最多 50 项，阻塞作业优先，然后按最近更新排序
```

- 作业键即幂等键，也是本地证据目录名。1–64 个 ASCII 字母、数字、`_`、`-`，首位须为字母或数字。只用非敏感标识，不放口令、个人信息或需求正文。
- 请求仅含键和 `v1`（默认）/ `baseline`。同键同请求返回原记录，包括终态；同键不同请求报冲突，不覆盖。不同键即不同任务，不按内容去重。未提供命令、URL、环境变量名、需求文件、输出路径、模型或额外参数的透传入口。
- `status` 的 `base/provider/model` 是这台 worker 的目标；`jobs` 含 `state`、`reason`、`attempts`（**认领次数，不是远端请求数**）、`cancel_requested` 和 Unix 秒时间。库和 `runs/` 都保存在 `--state-dir` 下。

## 授权执行一项（真实调用会消耗额度）

**没有费用授权就不要运行这一节。** 先核对 `status`、网关进程与端口归属、宿主模型配置、预算和需求。确认实例的代码、生成环境和挂载可信；此队列不是沙箱或多租户隔离层。非默认端口在 `init` 时指定，入队方不能更改。变更模型、provider 或部署前先清理未决任务，不要将旧队列指向新实例。

```bash
# 在私有 Bash 终端，只向本次 worker 提供工作台 Basic 密码
(
  read -rsp '工作台密码: ' YX_WORKBENCH_PASSWORD || exit 1
  printf '\n'
  export YX_WORKBENCH_PASSWORD
  "${Q[@]}" worker echo-001 --allow-model-call --timeout 900
)
```

缺少完整 opt-in 参数、作业不可认领、或其他作业正在执行/待核对时拒绝启动。一次授权不能授权下一项。队列不读取 `.env`、密码文件或提供方 key；不经 shell 拼接命令，只向固定位置的 workflow 子进程提供最小环境（固定系统 `PATH`、语言和 worker 环境中的 `YX_WORKBENCH_PASSWORD`）。不保存子进程 stdout/stderr。模型密钥仍由原宿主管理。

worker 返回 0 只表示 workflow 退出 0，即生成并导出；不等于试玩、账单核验或端到端验收。其他状态返回非零，可查 `status` / `reason`。证据位于 `$HOME/.yx-generation-queue/runs/echo-001/`（若已创建）。`run.json`、输入和 ZIP 是私有产物，不要从该目录执行生成代码或对外提供目录服务。

## 取消、超时与恢复

```bash
"${Q[@]}" cancel echo-001  # 不用密码、不发网络请求
"${Q[@]}" status echo-001
# worker 意外退出/主机重启后，显式运行；只改本地状态，不执行任务
"${Q[@]}" recover
```

| 状态                         | 含义及下一步                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `queued` / `claimed`         | 待处理 / 已原子认领，尚不可能启动生成。`cancel` 在启动前生效，转 `cancelled`。丢失 worker 的 `claimed` 用 `recover` 分类。                    |
| `running`                    | **已提交本地启动标记，可能已发起远端动作**，不代表已拿到 `turnId`。`cancel` 仅设置本地停止请求，活着的 worker 会停止观察并终止本地 workflow。 |
| `needs_review`               | 越过启动边界后发生非零退出、超时、中断、取消、丢失 worker，或已有同名证据目录。封存该键，同时阻止其他 worker 认领；只可人工核对。             |
| `exported`                   | workflow 正常退出；产物和试玩如何验证见[生成手册](generation.zh-CN.md)。                                                                      |
| `cancelled` / `failed_local` | 本作业已在启动前取消 / 启动前的本地认领次数已耗尽。均为终态；不会再执行。                                                                     |
| `closed_reviewed`            | 操作人核对后关闭，同键不能再运行；保留待核对原因。不代表远端成功、取消或费用为零。                                                            |

**为什么不能自动重试？** 认领和计数在一个 SQLite 写事务中完成。worker 在 `Popen` **之前**单独持久化 `running`。这两个系统间没有原子提交：即使崩溃于标记与实际启动之间，也只能保守转人工。仅在标记**之前**的本地故障（如缺少 worker 密码或 `claimed` 后进程丢失）能回到 `queued`；排除问题后需重新授权，**总共最多认领两次**，不会因一次授权连续尝试。标记之后连「可能没发出去」也不重试，不根据超时租约、本地文件缺失或远端错误文本判断可重发。

`--timeout` 为 worker 存活时对子进程的本地等待上限（1–1800 秒，默认 900 秒）；workflow 本身另有每个 HTTP 操作的超时。取消或超时可以终止本地进程，**不能撤销已发送的 turn、已创建的工程或已发生的扣费，也不能保证远端停止**。强杀 worker 后，已启动的 workflow 可能继续运行；它继承单 worker 文件锁。在其退出前，`recover`、新 worker、`resolve` 均拒绝操作。不要删除锁文件或仅凭陈旧 PID 杀进程。

**人工核对步骤：**

1. `status` 查看阻塞作业；`recover` 若提示仍有 worker/workflow 存活，先确认其本地状态并等到退出，勿并发启动替代进程。成功取得锁后，`recover` 只把遗留的 `running` 改为 `needs_review`，不根据退出猜测成功。
2. 查对应 `runs/键/run.json`（若有）的阶段、时间窗、`projectId`、`conversationId`、`turnId` 和产物哈希；到本实例工作台按 ID 或工程名 `YX Queue 键` 核对实际工程/会话，必要时核对提供方用量及账单。没有清单或 turn ID **不是**「未提交」的证据。若远端仍在进行，先人工处理并核实终态；证据不足就保持 `needs_review`。
3. 留存核对依据后，运行 `"${Q[@]}" resolve echo-001 --ack-checked`。这只将该键转入 `closed_reviewed`，解开实例的待核对门禁，不修复、不重发、不把结果改成通过。确实需要一次**新的**生成才另立新键、单独核预算并授权，不能换键绕过待核对状态。

`init` 不覆盖旧目录，操作命令不自动建库；库损坏、版本不识别、锁状态不明时停下来排查。不要手改 SQLite、删库、删 `runs/`、复制活动库再消费，或用旧备份回滚幂等历史。须在没有 worker/workflow 时备份整个私有状态目录；从备份恢复后，应先核实备份之后的远端活动，再决定是否有安全的新任务。

## 离线验证

```bash
python3 -I -B -m unittest discover -s tools/yx/queue -p 'test_*.py' -v
```

[测试](../../tools/yx/queue/test_queue.py)在临时目录内建库，把 CLI 复制到临时布局；其中 `workflow.py` 是只做本地文件操作的替身，不是真实入口。测试核对 argv 和最小凭据环境，并观察实际子进程的启动次数：同键幂等/冲突、未授权拒绝、并发认领、两侧崩溃窗口、父进程被杀但子进程仍持锁、超时、取消、有限的启动前重试及人工关闭后的行为。**这是队列生命周期实测；未测试真实 Daemon、模型、游戏生成或账单。**
