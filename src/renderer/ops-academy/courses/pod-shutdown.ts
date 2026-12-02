import type { Lesson } from "../types.js";

export const podShutdown: Lesson = {
  id: "pod-shutdown",
  title: "Pod 优雅终止：从 preStop 到最后一笔写入",
  goal: "用同一 Pod 的节点、容器和业务记录，算清退出还剩多久，查明停止信号到了谁，区分进程已退出和业务已收尾。",
  notes: [
    "以下均为合成摘录：Linux Pod 未共享进程命名空间，容器原在运行，kubelet 已看到正常优雅删除。除特别说明外，删除未覆盖 Pod 宽限，kubelet 和运行时没有重启；时间已对齐。",
    "Pod 未指定 terminationGracePeriodSeconds 时默认 30 秒，是宽限而非必须等满的时长。API 的 deletionTimestamp 在优雅删除时可表示预期删除时间，不是请求发起、节点收到通知或进程退出的实测时间。",
    "单次终止尝试里，先执行该容器的 preStop，再请求运行时停止容器；两段共用预算。到期时钩子还在运行，kubelet 会请求一次 2 秒的短延长，不应把它计入常规容量。",
    "先查实际停止信号，再查容器 PID 1 是否处理或转发它。镜像可声明 STOPSIGNAL；Kubernetes v1.33 引入的 lifecycle.stopSignal 为 Alpha，默认关闭，需开启 ContainerStopSignals 并指定 spec.os.name，才可覆盖镜像信号。Windows 仅支持 SIGTERM 和 SIGKILL，不套用本课的 Linux 示例。",
    "原生 sidecar（initContainers 项带容器级 restartPolicy: Always）自 v1.33 稳定。普通 containers 里的辅助进程即便也叫 sidecar，也没有同样的停止顺序保证。",
  ],
  sources: [
    {
      label: "Kubernetes · Pod 终止流程、停止信号、宽限与重试",
      url: "https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/",
    },
    {
      label: "Kubernetes API · ObjectMeta：deletionTimestamp 与删除宽限",
      url: "https://kubernetes.io/docs/reference/kubernetes-api/definitions/object-meta-v1-meta/",
    },
    {
      label: "Kubernetes · 容器生命周期钩子的执行、投递与失败事件",
      url: "https://kubernetes.io/docs/concepts/containers/container-lifecycle-hooks/",
    },
    {
      label: "Kubernetes · 原生 sidecar 的定义和停止次序",
      url: "https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/",
    },
  ],
  questions: [
    {
      id: "read-the-clocks",
      kind: "output",
      stem: "默认宽限，没有 preStop。交接单要填节点实际用了多久让容器退出。应取哪两个时刻？",
      evidence: `09:00:00  API 审计：收到删除请求
09:00:01  kubelet：开始本机终止流程
09:00:08  运行时：该 Pod 唯一容器已退出
API 快照：metadata.deletionTimestamp = 09:00:30Z（同日 UTC）`,
      choices: [
        [
          "09:00:00 至 09:00:08，共 8 秒",
          "这是收到 API 请求到退出的端到端用时，包含了节点开始处理前的一秒。",
        ],
        [
          "09:00:01 至 09:00:08，共 7 秒",
          "节点开始处理和运行时确认退出都是实测点。容器可以在宽限耗尽前自行退出。",
        ],
        [
          "09:00:01 至 09:00:30，共 29 秒",
          "末端用了 API 的预期删除时刻，而不是运行时的退出记录。",
        ],
        [
          "09:00:30 减去 30 秒作为节点起点，再计至 09:00:08",
          "字段和宽限不能还原 kubelet 何时开始工作；本题节点起点有独立记录。",
        ],
      ],
      answer: 1,
    },
    {
      id: "budget-after-hook",
      kind: "output",
      stem: "发布前复核：应用收到停止信号后，正常刷完缓冲区需要 12 秒。按本次观测，当前配置够吗？",
      evidence: `有效宽限 40 秒，单容器；以本次本机终止计时开始为 +0 秒。
+0s   preStop 开始
+32s  preStop 正常返回；应用记录收到 SIGTERM`,
      choices: [
        [
          "够；12 秒低于 Pod 配置的 40 秒",
          "40 秒不是 SIGTERM 后独享的窗口；前面已用了 32 秒。",
        ],
        [
          "够；钩子和应用从 +0 秒并行收尾，取两者较大值",
          "题中的这项刷写由停止信号触发，到 +32 秒才开始。",
        ],
        [
          "不够；钩子一旦超过宽限的一半，运行时就不再发信号",
          "没有各占一半的规则；这里甚至已有应用收到信号的记录。",
        ],
        [
          "不够；常规预算约剩 8 秒，比所需少约 4 秒",
          "32 + 12 = 44 秒。应缩短钩子，或按两段实测总耗时留出余量，而不是指望应用拿到第二份宽限。",
        ],
      ],
      answer: 3,
    },
    {
      id: "hook-at-deadline",
      kind: "case",
      stem: "另一个容器的 preStop 正在等本地队列清空。到期时钩子仍未返回，该按什么预期交接？",
      evidence: `有效宽限 20 秒；+20s：preStop 调用仍在运行，队列还剩 3 项。`,
      choices: [
        [
          "kubelet 会请求一次 2 秒短延长；不能承诺剩余 3 项能处理完",
          "这是钩子到期仍在执行时的一次短延长，不是常规排空窗口；应给钩子的等待设上限并核对队列结果。",
        ],
        [
          "只要队列长度还在下降，kubelet 就会每 2 秒续一次",
          "kubelet 不按应用队列进度循环续期。",
        ],
        [
          "日志里还没出现 SIGTERM，说明这 20 秒尚未开始计时",
          "宽限在钩子执行前已经开始，不以应用第一次记录信号为起点。",
        ],
        [
          "到 +20 秒即可把剩余 3 项标为丢失",
          "到期采样说明当时未处理完；是否后来完成或重试，要看逐项记录。",
        ],
      ],
      answer: 0,
    },
    {
      id: "failed-hook",
      kind: "output",
      stem: "钩子本应先暂停本地接单再返回。事件出现后，哪项值得写入故障记录？",
      evidence: `同一 Pod UID 和容器：
11:08:01  Warning  FailedPreStopHook  exec handler exited with status 1
11:08:02  应用：收到停止信号，进入退出处理`,
      choices: [
        [
          "已确认没有暂停接单；脚本失败会撤销先前动作",
          "非零退出不能说明失败发生在哪一步，也不会自动回滚脚本已做的事。",
        ],
        [
          "删除已被钩子否决；待脚本成功后才可能收到停止信号",
          "钩子失败不会取消这次删除；下条记录也表明终止在继续。",
        ],
        [
          "钩子失败，终止仍在继续；查接单开关的实际状态与脚本分步日志",
          "事件报告的是处理器失败，既不是完整脚本日志，也不是某项业务动作成功或失败的回执。",
        ],
        [
          "等待 kubelet 把失败的钩子重试成功，再核对接单状态",
          "生命周期钩子可能重复投递，但不保证因本次非零退出而重试到成功。",
        ],
      ],
      answer: 2,
    },
    {
      id: "effective-stop-signal",
      kind: "output",
      stem: "应用就是容器 PID 1，值班面板只统计 TERM 回调。计数为零，先补查哪条记录？",
      evidence: `Linux；运行时已确认遵从镜像 STOPSIGNAL。
实际镜像配置：StopSignal=SIGQUIT；容器未设 lifecycle.stopSignal，无 preStop。`,
      choices: [
        [
          "查 SIGQUIT 的发送与应用处理记录",
          "这里应使用镜像声明的 SIGQUIT。只观察 TERM 回调，无法判断停止信号有没有到达。",
        ],
        [
          "只查 SIGTERM；Linux 上 Pod 删除总会覆盖镜像信号",
          "containerd 和 CRI-O 在镜像未指定信号时默认用 SIGTERM，不表示一律覆盖镜像。",
        ],
        [
          "查 preStop 返回码；没有成功的钩子就发不出信号",
          "preStop 是可选的；这里没有钩子，不是等待钩子成功。",
        ],
        [
          "查先 TERM 后 QUIT 的间隔；两者应分别触发一次",
          "镜像信号在这里替代默认信号，并非在默认信号后再补发一个。",
        ],
      ],
      answer: 0,
    },
    {
      id: "pid-one-forwarding",
      kind: "output",
      stem: "同一应用换了启动脚本后，worker 不再打印“开始收尾”。哪项最直接解释这次差异？",
      evidence: `旧镜像：PID 1 = worker；新镜像：PID 1 = launcher，PID 12 = worker。
本次 PID 1 的记录：收到 TERM，忽略并继续等待子进程；未转发。
worker 仍注册着 TERM 处理器。`,
      choices: [
        [
          "worker 的处理器失效；运行时会同时向 PID 1 和所有子进程发 TERM",
          "普通停止信号的目标是容器主进程，并不保证广播给每个子进程。",
        ],
        [
          "应查镜像是否改用了 QUIT；面板里的 TERM 来自别的容器",
          "这里已有该容器 PID 1 收到 TERM 的记录，不需要换一种信号来解释。",
        ],
        [
          "等 launcher 继续等待，子进程自然就会继承这次 TERM",
          "等待子进程退出并不等于向子进程转发信号。",
        ],
        [
          "信号停在 launcher；核对入口能否 exec worker 或正确转发并等待",
          "worker 装了处理器也得先收到信号。这里不是仅凭缺日志猜测：启动器已记录忽略且未转发。",
        ],
      ],
      answer: 3,
    },
    {
      id: "drain-versus-flush",
      kind: "case",
      stem: "旧进程停止接新连接后，能否签收“最后一批请求已完整交付”？",
      evidence: `+3s   应用关闭监听；已有连接 2 条
+7s   已有连接 0 条；异步写出队列还有批次 B7
+8s   应用记录 flush(B7) 开始；本次采样到此为止`,
      choices: [
        [
          "可以；连接数归零说明 B7 已持久化",
          "连接与异步队列不是同一种计数；+7 秒仍明确有待写批次。",
        ],
        [
          "不能；查在途请求的完成记录，再按 B7 查写出完成和接收端确认",
          "关闭监听、已有连接结束、异步结果被接收是不同的事。flush 开始还不是完成回执。",
        ],
        [
          "可以；flush 一开始，运行时就会等到接收端确认才停容器",
          "容器运行时并不理解 B7 的业务协议，也不会据此延长宽限。",
        ],
        [
          "不能；必须让原来的两条连接一直保持到进程退出",
          "目标是确认请求和写出的结果，而不是让已完成的连接保持打开。",
        ],
      ],
      answer: 1,
    },
    {
      id: "kill-evidence",
      kind: "output",
      stem: "旧容器最后只有半条交付记录。这些证据足以支持哪条事故结论？",
      evidence: `同一容器 ID，按发生顺序：
应用：发送批次 B9，等待回执
运行时：停止等待超时，向仍在运行的进程发送 SIGKILL
终止状态：exitCode=137；未收集接收端流水`,
      choices: [
        [
          "发生 OOM；137 足以确定是内存不足而不是停止超时",
          "137 本身不标识发送者或原因；这里有运行时到期发送 SIGKILL 的直接记录。",
        ],
        [
          "B9 一定丢失；旧容器退出前没有收到回执",
          "接收端可能已处理但尚未回执。不能仅凭发送端缺记录就判丢失或直接重发。",
        ],
        [
          "确认这次到期后强制终止了剩余进程；B9 的结果须按批次号对账",
          "SIGKILL 不给应用再运行收尾处理器的机会，但不能反推出之前那次发送是否生效。",
        ],
        [
          "B9 一定成功；发送日志早于 SIGKILL",
          "开始发送的日志不是接收端确认，更不是业务提交凭据。",
        ],
      ],
      answer: 2,
    },
    {
      id: "sidecar-order",
      kind: "case",
      stem: "主程序最后要经 relay 交付日志。比较以下两份清单：所有进程都能在宽限内退出，没有自定义停机协调，哪种次序可依赖？",
      evidence: `Kubernetes v1.33，A、B 的容器名称相同，但声明位置不同：
A  containers: [app, relay, shipper]
B  containers: [app]；initContainers: [shipper, relay]，两项各设 restartPolicy: Always`,
      choices: [
        [
          "A 按 app → relay → shipper；B 的停止次序也相同",
          "A 的 containers 列表位置不约定先后；即使某轮恰好这样退出，也不能作为约定。",
        ],
        [
          "A 无顺序保证；B 先停 app，再按 shipper → relay 停",
          "B 的原生 sidecar 按声明的逆序而非正序停止。",
        ],
        [
          "A 和 B 的 relay 都可依赖最后停止，因为它负责日志",
          "kubelet 不会从名称或日志职责推断依赖；B 中最后停止的也不是 relay。",
        ],
        [
          "A 无顺序保证；B 等 app 退出，再按 relay → shipper 停",
          "B 的两项是原生 sidecar，正常宽限内按逆序停止。主程序若耗尽宽限，不能保证各辅助容器还有时间优雅收尾。",
        ],
      ],
      answer: 3,
    },
    {
      id: "restart-during-stop",
      kind: "output",
      stem: "首轮宽限 30 秒，40 秒后容器还在退出。哪种解释同时符合关停记录和钩子语义？",
      evidence: `同一 Pod UID、同一容器 ID：
14:00:00  kubelet 开始第一次终止尝试；preStop 发起收尾通知
14:00:18  等待进程退出期间 kubelet 重启
14:00:25  kubelet 恢复并重新处理终止；接收端又见同一收尾通知`,
      choices: [
        [
          "重试从头使用原始 30 秒；核对重复通知是否按业务键去重",
          "等待期间 kubelet 或容器运行时管理服务重启，终止会按完整原始宽限重新尝试。钩子可能重复投递，通知出现两次不等于业务执行两次。",
        ],
        [
          "重试只剩 5 秒；14:00:30 之后的记录一定来自新容器",
          "这不是从第一次起点机械扣除停机时间的路径，而且容器 ID 相同。",
        ],
        [
          "这是慢钩子的 2 秒延长反复生效；无需核对重启时间",
          "一次短延长与管理进程重启后从头重试是两种机制。题中有明确的重启与恢复记录。",
        ],
        [
          "通知出现两次表明收到两次独立删除请求，应按两次事故登记",
          "同一次终止的钩子就可能被再次投递；判断请求次数需查 API 审计，而非数通知。",
        ],
      ],
      answer: 0,
    },
  ],
};
