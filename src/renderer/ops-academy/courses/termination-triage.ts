import type { Lesson } from "../types.js";

const base = "https://kubernetes.io/docs/";
export const terminationTriage: Lesson = {
  id: "deployment-terminating",
  title: "看到 Terminating：先找对象，再决定查哪一层",
  goal: "区分 Deployment 删除、旧 Pod 退出、容器曾经终止，以及实际上尚未开始的删除。先把名字绑定到 UID、owner 和同一时间线。",
  notes: [
    "以下是普通 Deployment 管理的 ReplicaSet 和 Pod。kubectl get pods 的 STATUS=Terminating 是客户端显示，不是 Pod 的 status.phase；Deployment 也没有名为 Terminating 的 phase。检查每个对象自己的 metadata.deletionTimestamp、finalizers 和 ownerReferences。",
    "同样是少一个旧副本，原因可以是模板滚动更新、人工/HPA 缩容、单个 Pod 被删除或经 eviction 驱逐、父对象被级联删除。区分触发原因和清理为什么慢：单看终止中的一行不能同时回答两者。",
    "用工单、审计或已知采样记录确定发起时间。优雅删除的 deletionTimestamp 表示预期删除时间，并不总是请求发起时刻；kubectl get 的 AGE 是对象年龄，不是卡住时长。",
  ],
  sources: [
    {
      label: "Kubernetes · Pod 生命周期与显示状态",
      url: base + "concepts/workloads/pods/pod-lifecycle/",
    },
    {
      label: "Kubernetes · Deployment 策略和终止副本",
      url: base + "concepts/workloads/controllers/deployment/",
    },
    {
      label: "Kubernetes · 自愿中断与 PDB 的边界",
      url: base + "concepts/workloads/pods/disruptions/",
    },
    {
      label: "Kubernetes · API 驱逐和 429",
      url: base + "concepts/scheduling-eviction/api-eviction/",
    },
    {
      label: "kubectl · Deployment rollout status 判断（v1.34 源码）",
      url: "https://github.com/kubernetes/kubernetes/blob/v1.34.0/staging/src/k8s.io/kubectl/pkg/polymorphichelpers/rollout_status.go",
    },
  ],
  questions: [
    {
      id: "which-object",
      kind: "output",
      stem: "交班消息只说“Deployment 在 Terminating”。从摘录能定位到哪一个对象？",
      evidence:
        "练习命名空间 training，12:00:10 同一份采样：\nDeployment lantern (D1)：deletionTimestamp=<空>\n旧 ReplicaSet R1 属于 D1；Pod lantern-old (P1) 属于 R1\nkubectl get pod 的 STATUS=Terminating；P1.status.phase=Running，P1.deletionTimestamp 非空",
      choices: [
        [
          "D1 已进入一个叫 Terminating 的 Deployment phase",
          "Deployment 没有这个 phase；D1 的删除时间戳也为空。",
        ],
        [
          "P1 的删除已被记录，D1 自身未被标记删除",
          "显示列和 Pod phase 可以不同；接下来核对 P1 的宽限期、节点与清理进展。",
        ],
        ["P1 进程一定已经退出", "API 对象上的删除标记不是节点上的退出回执。"],
        [
          "R1 必然也是正在被删除的对象",
          "缩小旧 RS 的副本数也会删除 Pod，不要求删除 RS 本身。",
        ],
      ],
      answer: 1,
    },
    {
      id: "age-versus-duration",
      kind: "output",
      stem: "要判断是否“卡了 9 天”，应怎样解读这些时间？",
      evidence:
        "Pod AGE=9d；审计记录：今天 12:00:00 接受其优雅删除\n该请求宽限 30 秒，deletionTimestamp=12:00:30；采样时刻 12:00:08",
      choices: [
        ["9d 是这次退出用了 9 天", "AGE 从对象创建算起，不是终止耗时。"],
        [
          "时间戳在未来，说明 API 尚未接受删除",
          "优雅删除时预期删除时间可以晚于请求时刻。",
        ],
        [
          "可以断言还剩恰好 22 秒进程必定消失",
          "节点处理、控制器和最终清理都有自己的进展，不能作精确保证。",
        ],
        [
          "从已知请求到采样仅过 8 秒，不能凭 AGE 报长时间卡住",
          "结合该 Pod 的 UID、请求宽限与后续采样，再判断清理是否异常。",
        ],
      ],
      answer: 3,
    },
    {
      id: "why-old-rs",
      kind: "output",
      stem: "模板更新与纯缩容都会看到旧 Pod 退出。哪份证据最支持这次是单纯缩容？",
      evidence:
        "同一 Deployment UID；发布台账：期望从 6 改为 4\n前后 .spec.template 相同，现有 RS 的期望副本从 6 降至 4，未产生新版本 RS",
      choices: [
        [
          "期望数减少且模板未变，现有 RS 正在减少 Pod",
          "这与纯缩容一致；是否由 HPA 或人工发起还需独立记录。",
        ],
        [
          "两个 Pod 都带 Terminating，所以一定发生模板回滚",
          "退出的表现不能区分缩容和更新。",
        ],
        ["一定使用了 Recreate 策略发布新镜像", "题中未见模板改变。"],
        ["Deployment 已被删除", "缩容后仍有正数期望副本，并非对象删除证据。"],
      ],
      answer: 0,
    },
    {
      id: "replacement-is-not-new-release",
      kind: "case",
      stem: "维护记录显示单个 Pod 经批准驱逐。随后出现同一个 RS 拥有的新 UID，模板、期望副本数均未变化。应该怎样解释？",
      choices: [
        [
          "新 UID 证明 Deployment 新增 revision",
          "ReplicaSet 也会按同一模板创建替代 Pod。",
        ],
        [
          "新 Pod 继承了原 UID，所以可以把两者日志连成一条",
          "Pod 重建后是另一个对象，名字、标签不能代替 UID。",
        ],
        [
          "控制器在补足副本；新 Pod 被创建不证明旧容器已经停止",
          "把新、旧 UID 与节点分开追踪，尤其不要从新副本可用反推旧节点处置完毕。",
        ],
        ["要等旧 RS 本身被删除才允许补副本", "旧 RS 仍可作为当前有效控制者。"],
      ],
      answer: 2,
    },
    {
      id: "pdb-not-killing",
      kind: "output",
      stem: "节点维护同事说“Pod 被 PDB 卡在 Terminating”。下面的证据是否支持这个说法？",
      evidence:
        "对目标 Pod 的 eviction API 返回 429，错误明确为违反 PDB；\nPod UID 未变，metadata.deletionTimestamp 为空；同一时刻 disruptionsAllowed=0",
      choices: [
        [
          "支持：PDB 已经发出停止信号但在等待应用退出",
          "PDB 的拒绝发生在这次 eviction 被允许之前。",
        ],
        [
          "不支持：这次驱逐申请未获准，当前对象尚未标记删除",
          "交接为驱逐被预算阻挡，不应诊断为 preStop 慢。普通 Deployment 的滚动更新也不受 PDB 如同 eviction 一样直接拦截。",
        ],
        [
          "429 总能唯一证明 PDB 拒绝，无须看原因",
          "应核对错误与 PDB；题目已明确原因，一般的 429 也可能源于其他限制。",
        ],
        ["可据此断定 kubelet 服务故障", "没有该删除已传到节点的证据。"],
      ],
      answer: 1,
    },
    {
      id: "rollout-not-started",
      kind: "case",
      stem: "RollingUpdate 期望 3，maxUnavailable=0、maxSurge=1。新 RS 的 1 个 Pod Pending，3 个旧 Pod 都可用且其 deletionTimestamp 均为空。先查哪一条链？",
      choices: [
        [
          "检查这三个旧 Pod 的 preStop 为什么运行太久",
          "没有标记删除，不应先假定正在执行 preStop。",
        ],
        [
          "把 rollout status 的 --timeout 改大就能让新 Pod 排上节点",
          "客户端观察期限不改变调度与容量。",
        ],
        ["先断定旧 Pod 被某个 finalizer 挡住", "现有证据没有待删除对象。"],
        [
          "查新 Pod 的 FailedScheduling 等事件、资源请求和约束，并与发布策略对照",
          "不能损失旧可用副本，唯一的额外新副本又未就绪，是发布推进缓慢，不是旧 Pod 卡死。",
        ],
      ],
      answer: 3,
    },
    {
      id: "reported-old-replicas",
      kind: "output",
      stem: "单凭这行 rollout status 文本，能否报“已有两个具体容器在等 SIGTERM”？",
      evidence:
        'Waiting for deployment "lantern" rollout to finish: 2 old replicas are pending termination...\n没有逐 Pod 的 UID、删除标记、节点或进程记录。',
      choices: [
        [
          "不能。先取同一代 Deployment/RS 状态，再定位旧 Pod 与各自的删除标记",
          "该提示来自控制器状态中的副本计数比较，不是 kubectl 查询了两个 kubelet 的信号处理进度。",
        ],
        ["能，并且知道两者都在跑 preStop", "状态消息不提供逐容器钩子信息。"],
        [
          "能，因为 pending termination 就是 Pod 的正式阶段",
          "它既不是 status.phase，也不是节点回执。",
        ],
        [
          "不能，所以可以把这条发布直接标为成功",
          "观察不足不能反过来作为发布已完成的证据。",
        ],
      ],
      answer: 0,
    },
    {
      id: "temporary-overlap",
      kind: "output",
      stem: "为何实际列出的 Pod 总条数可以暂时多于 replicas + maxSurge？",
      evidence:
        "同一 Deployment UID，以 owner 链过滤：期望 3，maxSurge=1；\n4 个非终止 Pod，另有 2 个旧 UID 正在宽限期退出；查询共 6 行。",
      choices: [
        ["这 6 行全算成当前可用副本", "终止中的 Pod 与可服务/可用不等价。"],
        [
          "应立即认定控制器创建了 2 个非法副本",
          "不能把对象清单的所有行都等同于策略中的活跃副本。",
        ],
        [
          "终止中的对象在清理期间还可能占资源，不能把 maxSurge 当所有存留行的硬上限",
          "先分组非终止与终止副本，再看配额、资源和退出进展。若版本提供 terminatingReplicas 可作辅助，字段缺失不代表数值为 0。",
        ],
        ["说明用户一定刚把 replicas 改成了 6", "当前 spec 的期望仍为 3。"],
      ],
      answer: 2,
    },
    {
      id: "recreate",
      kind: "case",
      stem: "Recreate 策略下进行一次模板升级：旧 RS 已缩到 0，节点仍在回报旧 Pod 退出中，新版本暂未启动。这跟普通 RollingUpdate 有什么不同？",
      choices: [
        [
          "新版本必在旧实例收到信号前启动",
          "这是把允许新旧并行的思路套到了 Recreate。",
        ],
        [
          "模板升级时先终止旧实例，再创建新版本，可能出现空窗",
          "先区分策略及触发原因；手动删除单个 Pod 时 RS 的替换行为不等同于一次 Recreate 升级。",
        ],
        [
          "Recreate 保证任何时刻在物理世界绝不可能有两个实例",
          "节点失联等情形需要独立的节点侧证据，部署策略不提供分布式 fencing 保证。",
        ],
        [
          "切换到 Recreate 可以解释所有 Pod 删除的阻塞原因",
          "策略规定交接顺序，不解释存储卸载、finalizer 或节点异常。",
        ],
      ],
      answer: 1,
    },
  ],
};

export const terminationTraffic: Lesson = {
  id: "terminating-traffic",
  title: "旧 Pod 还在收流量：区分端点摘除、长连接和发布完成",
  goal: "用 EndpointSlice、应用和入口的独立时间线，判断哪些流量还能进入，以及哪些结论尚不可签收。",
  notes: [
    "以下均为普通 selector Service、publishNotReadyAddresses=false。EndpointSlice 可保留 terminating 端点；ready 和 serving 回答不同问题。摘除不是等待某个 preStop 完成后才串行执行。",
    "用目标 Pod UID、端点的 targetRef、端口和协议对齐采样。不要把 L4 连接与每个 HTTP 请求当成同一个负载均衡单位，也不保证所有数据面同一毫秒更新。",
  ],
  sources: [
    {
      label: "Kubernetes · EndpointSlice conditions",
      url: base + "concepts/services-networking/endpoint-slices/",
    },
    {
      label: "Kubernetes · Pod 与端点终止过程示例",
      url: base + "tutorials/services/pods-and-endpoint-termination-flow/",
    },
    {
      label: "Kubernetes · Service 流量策略与终止端点",
      url: base + "reference/networking/virtual-ips/",
    },
  ],
  questions: [
    {
      id: "slice-conds",
      kind: "output",
      stem: "普通 Service 的旧端点如下。哪项准确区分了“退出中”和“还能排空”？",
      evidence:
        "同一 EndpointSlice 端点：targetRef.uid=P1\nconditions: {ready: false, serving: true, terminating: true}",
      choices: [
        [
          "serving=true 表明 Pod 不在退出",
          "终止标记与能否继续服务是两个维度。",
        ],
        ["ready=false 证明进程已经退出", "未就绪不是进程死亡证明。"],
        [
          "这组状态支持“退出中的后端可能仍有能力收尾”，并非正常就绪端点",
          "可根据策略和数据面处理排空；不能推断任何请求都必达或必断。",
        ],
        [
          "该地址必定已从所有节点的转发表清除",
          "API 端点状态不是所有节点已完成编程的确认。",
        ],
      ],
      answer: 2,
    },
    {
      id: "keepalive",
      kind: "case",
      stem: "旧端点已不再被正常选作新连接的目的地。网关仍通过删除请求前建立的 HTTP/1.1 keep-alive 连接向旧 Pod 写了一次请求，能说明什么？",
      choices: [
        [
          "这是既有连接复用，不能单凭它断言新 TCP 连接仍选到旧端点",
          "核对建立连接的时间、连接 ID、upstream 与 Pod 收尾策略。",
        ],
        [
          "每个 HTTP 请求必定由 kube-proxy 重新选后端",
          "L4 的转发粒度与 HTTP 请求不等价。",
        ],
        ["说明 etcd 丢失了删除记录", "应用日志不能直接证明存储异常。"],
        ["说明所有新用户流量都没有迁移", "一个请求不能说明整个流量分布。"],
      ],
      answer: 0,
    },
    {
      id: "parallel-drain",
      kind: "output",
      stem: "同一 UID 的应用停止接新连接与端点变化到达网关的时刻不完全相同。最有价值的后续核查是什么？",
      evidence:
        "11:00:01 应用开始退出；11:00:02 局部网关出现 502\n11:00:04 该网关才观察到端点变化，尚无具体失败请求归属。",
      choices: [
        ["看到 502 就宣布所有应用 OOM", "没有终止原因或内存证据。"],
        [
          "固定在所有工作负载多等 4 秒就能证明彻底修复",
          "一次观察不是所有拓扑下的时延上界。",
        ],
        [
          "认为端点摘除必定先于应用开始退出",
          "节点侧退出和控制面更新没有这种全局同步顺序。",
        ],
        [
          "将同批失败请求的 upstream、连接时间与该 UID 的应用日志对齐",
          "时间重叠提示可能的排空竞态，但仍要核实失败请求是否真到了这个后端。",
        ],
      ],
      answer: 3,
    },
    {
      id: "all-local-terminating",
      kind: "case",
      stem: "在支持 ProxyTerminatingEndpoints 的 kube-proxy 版本中，externalTrafficPolicy=Local；收到外部流量的节点没有正常就绪的本地端点，所有本地端点都在终止，其中仍有 serving 的端点。这时哪句话稳妥？",
      choices: [
        ["一定转发到异节点的普通端点", "这忽略了 Local 策略的本地约束。"],
        [
          "可在相应条件下转向仍能服务的本地终止端点以排空流量",
          "这是有条件的回退，不是说只要 terminating=true 就应接收所有新流量。",
        ],
        ["kube-proxy 会让旧 Pod 撤销删除", "数据面选路不会撤销 API 删除。"],
        [
          "只要发现这类转发就应认定规则失效",
          "先查版本、Local 策略、节点端点集合和 serving 状态。",
        ],
      ],
      answer: 1,
    },
    {
      id: "handoff",
      kind: "case",
      stem: "新模板已可用，rollout status 返回成功。维护方还要证明旧写入者已经安全退出，才允许转交独占资源。哪份交接正确？",
      choices: [
        [
          "已满足 rollout 状态判据；旧进程停止、连接排空和独占资源释放需分别取证",
          "副本可用计数不会替代旧节点运行时或存储提供方对所有权的确认。",
        ],
        [
          "只凭 status 成功就签字确认卷已从旧节点卸载",
          "发布结果没有给出卷或节点的回执。",
        ],
        [
          "若旧 Pod 行不再可见，物理机器一定已关机",
          "API 记录不存在不能证明节点物理状态。",
        ],
        [
          "只有业务接口一次返回 200，其他状态全可省略",
          "业务检查验证一条路径，不能证明旧写入者不再存在。",
        ],
      ],
      answer: 0,
    },
  ],
};
