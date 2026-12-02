import type { Lesson } from "../types.js";

export const terminationBlockers: Lesson = {
  id: "termination-blockers",
  title: "删除卡在哪一层：从 Pod、卷追到控制器",
  goal: "看到 Terminating 时，能指出哪个 API 对象还在、哪个组件最后报告了什么，以及还缺谁的确认。",
  notes: [
    "各题相互独立，摘录均为模拟记录；同题时刻为同日 UTC，UID 用短代号表示。只在已授权范围内读取对象、事件和对应时段的日志；没有节点或存储侧权限时，把对象 UID、节点、卷标识和时间窗交给负责团队核对。",
    "Pod 列表的 STATUS 是给人看的摘要，Terminating 不是 Pod phase。metadata.deletionTimestamp 已设置表示对象已进入删除流程；它不是进程退出时间。网络分区时，即使旧 UID 在 API 中消失或出现同名新 UID，也不能据此确认旧节点上的进程已停。",
    "节点上的停止容器、卸载卷，与存储控制器从节点解除卷附加，是不同操作。读卷错误先看它属于哪个 Pod UID、节点和操作，再看有没有更新的结果；不能凭一条旧告警判定 Pod 一直留在 API 的原因，更不能据此判定可以接管写入。",
    "读 finalizer 先认对象：Pod 上的自定义键、PVC/PV 各自的保护键和前台删除属主上的 foregroundDeletion 等待的条件不同。Namespace 删除则要看它的 status.conditions：还有已知内容，与还没能发现全部资源，是两种不同的交接。",
  ],
  sources: [
    {
      label: "Kubernetes：Pod 生命周期、UID 与 phase",
      url: "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/",
    },
    {
      label: "Kubernetes：节点心跳、Lease 与 Ready Unknown",
      url: "https://kubernetes.io/docs/concepts/architecture/nodes/#node-heartbeats",
    },
    {
      label: "Kubernetes：网络分区时，被标记删除的 Pod 仍可能运行",
      url: "https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/#taint-based-evictions",
    },
    {
      label: "Kubernetes：kubelet 和容器运行时之间的 CRI",
      url: "https://kubernetes.io/docs/concepts/containers/cri/",
    },
    {
      label: "Kubernetes：节点侧卸载与控制器侧解除附加的顺序及数据风险",
      url: "https://kubernetes.io/docs/concepts/cluster-administration/node-shutdown/#storage-force-detach-on-timeout",
    },
    {
      label:
        "Kubernetes API：VolumeAttachment 的目标节点、附加状态和最近一次错误",
      url: "https://kubernetes.io/docs/reference/kubernetes-api/config-and-storage-resources/volume-attachment-v1/",
    },
    {
      label:
        "Kubernetes 上游 v1.34.0：附加控制器向请求用卷的 Pod 报告 Multi-Attach",
      url: "https://github.com/kubernetes/kubernetes/blob/v1.34.0/pkg/controller/volume/attachdetach/reconciler/reconciler.go#L376-L437",
    },
    {
      label: "Kubernetes：finalizer 键与负责清理的控制器",
      url: "https://kubernetes.io/docs/concepts/overview/working-with-objects/finalizers/#how-finalizers-work",
    },
    {
      label: "Kubernetes：使用中的 PVC 与已绑定的 PV 如何受保护",
      url: "https://kubernetes.io/docs/concepts/storage/persistent-volumes/#storage-object-in-use-protection",
    },
    {
      label: "Kubernetes：前台、后台级联删除与垃圾收集器缓存",
      url: "https://kubernetes.io/docs/concepts/architecture/garbage-collection/#cascading-deletion",
    },
    {
      label: "Kubernetes：Namespace 删除是异步操作",
      url: "https://kubernetes.io/docs/tasks/administer-cluster/namespaces/#deleting-a-namespace",
    },
    {
      label: "Kubernetes 上游 v1.34.0 API 定义：Namespace 删除条件分别描述什么",
      url: "https://github.com/kubernetes/kubernetes/blob/v1.34.0/staging/src/k8s.io/api/core/v1/types.go#L6984-L6993",
    },
    {
      label: "Kubernetes：API 聚合层、APIService 和扩展 API 的发现请求",
      url: "https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/apiserver-aggregation/",
    },
  ],
  questions: [
    {
      id: "last-node-observation",
      kind: "output",
      stem: "09:06 时，哪条交班记录同时尊重了控制面的观测和节点侧的未知状态？",
      evidence:
        "09:00  node-a 的 Lease 最后一次续约\n09:03  Node Ready=Unknown；节点团队尚未取得电源或主机状态\n09:06  Pod P1 仍绑定 node-a：列表 STATUS=Terminating；API status.phase=Running，deletionTimestamp 已设置",
      choices: [
        [
          "P1 在 09:06 仍在执行，因为刚读到的 phase 是 Running",
          "09:06 是读取 API 的时刻，不是 kubelet 最后确认进程状态的时刻。",
        ],
        [
          "节点心跳已中断；API 中的 P1 正在删除，但进程是否已停止要请节点团队独立核实",
          "Ready=Unknown 表示控制面缺少新状态，不等于节点断电。Terminating 是显示标签，与保留的 Running phase 并不矛盾。",
        ],
        [
          "09:00 是 node-a 的关机时刻，可以按这个时间登记停机",
          "最后一次续约只给出最后一次成功通信的时间；之后也可能是网络分区。",
        ],
        [
          "两个输出冲突，应等 status.phase 也变为 Terminating 再上报",
          "Pod phase 没有 Terminating 这个取值；等待两列相等不能解决节点观测缺口。",
        ],
      ],
      answer: 1,
    },
    {
      id: "replacement-is-not-stop-receipt",
      kind: "case",
      stem: "归档中先有旧 Pod，后有同名新 Pod。要回答“旧实例最后何时停止写入”，这份记录能支持哪一步？",
      evidence:
        "同一集群与命名空间，Pod 名 writer-0。09:10 UID=P1，node-a 已失联；09:16 按名读取返回 NotFound；09:18 UID=P2，node-b，Pending。至 09:20 仍无 node-a 的运行时或存储侧确认。",
      choices: [
        [
          "把 09:16 当成 P1 的最后写入时间",
          "NotFound 是 API 查询结果，不是旧进程的停止回执，也不是最后一次 I/O 的记录。",
        ],
        [
          "接着查 P2 的容器退出时间，就能补出 P1 的停写时间",
          "UID 不同，P2 的容器状态记录不属于 P1，名字相同也不能拼接。",
        ],
        [
          "把 P2 的 Pending 作为 P1 仍持有写权限的依据",
          "Pending 可以有多种原因，本身没有解释旧节点能否访问存储。",
        ],
        [
          "记录 P1 和 P2 是不同实例；P1 何时停写未知，按旧 UID、节点和卷升级核查",
          "时间线只划定了 API 对象更替。缺少旧节点和存储侧证据时，不报告已停写，也不据此批准新写者接管。",
        ],
      ],
      answer: 3,
    },
    {
      id: "cri-stop-timeout",
      kind: "output",
      stem: "不是每次 Terminating 都遇到了失联节点。根据这个窗口，应把哪组材料先交给谁？",
      evidence:
        "10:00–10:03  node-b Ready=True，Lease 持续续约\n10:01、10:02  同一 Pod P3 的 kubelet 记录：StopContainer(container=C3) → rpc error: DeadlineExceeded\n10:03  P3 的 deletionTimestamp 已设置；窗口内尚无后续停止结果",
      choices: [
        [
          "交节点运行时团队：按 P3、C3 和报错时刻对照 kubelet 与 CRI 运行时日志，核实后续结果",
          "这是 kubelet 调用运行时停止指定容器时没有及时拿到成功回执。超时不证明稍后没有停，也不等于整个 kubelet 失联。",
        ],
        [
          "交网络团队：把 DeadlineExceeded 记为控制面收不到 node-b 心跳",
          "超时属于 StopContainer 这次调用；同一窗口的 Lease 正在续约。",
        ],
        [
          "交调度团队：查 P3 为什么还没选到节点",
          "已有 node-b 上针对 C3 的停止请求，眼前的问题不是新 Pod 选点。",
        ],
        [
          "按 Ready=True 结案，登记该节点上的容器均已正常退出",
          "节点 Ready 是节点级条件，不能替代某个容器的停止结果。",
        ],
      ],
      answer: 0,
    },
    {
      id: "unmount-is-not-detach",
      kind: "output",
      stem: "监控把告警归为 FailedUnmount。要核实具体是哪一步失败，怎样解读下面已经取得的材料？",
      evidence:
        "10:20  node-c 上 P4 对应卷 data-4，节点 CSI 日志：NodeUnpublishVolume → target is busy\n10:21  该卷在 node-c 的 VolumeAttachment：status.attached=true，未记录 detachError\n10:22  P4 的 API 对象仍可读取，已标记删除。",
      choices: [
        [
          "解除附加（detach）已经失败；attached=true 就是控制器返回的错误码",
          "attached 是报告的附加状态，不表示尝试过解除附加。这里也没有该操作的错误记录。",
        ],
        [
          "解除附加已成功，因为没有 detachError",
          "没有最近一次解除附加错误，不是操作成功的回执；采样时报告的仍是 attached=true。",
        ],
        [
          "10:20 失败的是节点侧目标挂载点清理；分别查同一卷的节点重试和控制器解除附加记录",
          "NodeUnpublishVolume 作用在节点挂载点，ControllerUnpublishVolume 对应控制器侧解除附加。按卷、节点和先后顺序核对，不能单凭一次卸载错误认定它是 Pod 对象长留的唯一原因。",
        ],
        [
          "10:22 还能读到 P4，就说明其应用进程一直占着挂载点",
          "Pod 对象存在并不能指出谁占用挂载点；10:20 的 busy 也没有给出占用者身份或 10:22 的状态。",
        ],
      ],
      answer: 2,
    },
    {
      id: "multi-attach-event-owner",
      kind: "output",
      stem: "新 Pod 的告警提到旧节点。这条告警直接解释的是哪一侧的问题？",
      evidence:
        "单节点附加的 CSI 卷 data-5：10:30 旧 P5 在 node-a 上进入删除；10:34 新 P6 已分配到 node-b。\n10:35 P6 的事件 FailedAttachVolume：Multi-Attach error，卷已独占附加到另一节点。此时未取得 P5 的进程状态。",
      choices: [
        [
          "P5 在 10:35 仍在写盘，告警检测到了它的写请求",
          "事件描述卷附加冲突，不是 I/O 观测；旧侧的附加关系可比使用它的进程持续得更久。",
        ],
        [
          "P6 此次向 node-b 附加卷受阻；按 PV 和两个节点核对 VolumeAttachment，再请存储团队确认后端状态",
          "事件属于 P6，直接影响新端用卷。它没有给 P5 的存活、停写或 API 对象是否消失作证。",
        ],
        [
          "P5 的卸载操作刚报错，应把这条事件记入 P5 的节点卸载日志",
          "10:35 的操作和目标是新端附加；要判断旧端卸载，需要旧节点对应卷的记录。",
        ],
        [
          "P6 已经成功挂载了卷，只是应用还没报告就绪",
          "已分配节点不代表卷已附加或挂载；事件恰好记录了本次附加失败。",
        ],
      ],
      answer: 1,
    },
    {
      id: "custom-pod-finalizer-controller",
      kind: "case",
      stem: "容器退出与 Pod API 对象消失之间出现空档。哪个团队可以核实这道删除条件？",
      evidence:
        "11:00  Pod P7 已标记删除，唯一 finalizer 为 archive.example.com/receipt\n11:02  所有容器已有退出记录\n11:03–11:07  该键的归档控制器对 P7 重复记录：读取归档回执被拒绝；11:08 同一键仍在。",
      choices: [
        [
          "应用团队：只有应用再次报告进程退出，API 才会自动忽略该键",
          "退出记录不满足自定义归档条件；API 不会因容器退出而忽略 finalizer。",
        ],
        [
          "存储团队：看到 receipt 键即可确认归档数据未写入",
          "控制器未能读回回执，不等于归档从未写入；键名本身也不是外部系统的结果。",
        ],
        [
          "垃圾收集团队：把这个键当成 P7 的前台级联标志，找它的从属 ReplicaSet",
          "该键标识自定义清理约定，并非 foregroundDeletion；这里有直接对应的归档控制器记录。",
        ],
        [
          "归档控制器团队：附 P7 的 UID、键名和拒绝时段，核对其授权、回执和后续处理记录",
          "控制器需核实约定的清理条件，才能完成该键对应的收尾。当前可以定位未完成的条件，不能代替它宣告清理成功。",
        ],
      ],
      answer: 3,
    },
    {
      id: "claim-and-volume-protection",
      kind: "output",
      stem: "两个存储对象都收到删除请求。哪一对只读核查分别对应它们自己的使用保护？",
      evidence:
        "11:20 同次采样：ns-a 内已调度的 Pod P8 使用 PVC ledger；PVC ledger 的 spec.volumeName=pv-8，含 kubernetes.io/pvc-protection。\n集群级 PV pv-8 仍绑定此 PVC（claimRef.uid 与其 UID 匹配），含 kubernetes.io/pv-protection。PVC 和 PV 均有 deletionTimestamp。",
      choices: [
        [
          "对 PVC 查同命名空间仍使用它的 Pod；对 PV 查是否仍与 PVC 绑定",
          "pvc-protection 保护被 Pod 使用的申领，pv-protection 保护仍与申领绑定的卷。要分别跟踪各自的引用和对象状态。",
        ],
        [
          "对 PVC 查它是否仍与 PV 绑定；对 PV 只查 P8 的应用是否还有写请求",
          "把两道保护的判据混在了一起。PVC 使用保护看 Pod 使用关系，PV 使用保护看与申领的绑定，不以实时 I/O 为判据。",
        ],
        [
          "在 P8 的 metadata.finalizers 中查这两个键，就能解释 P8 是否能被删除",
          "摘录中的键分属 PVC 和 PV，不会因 Pod 引用卷就成为 Pod 自己的 finalizer。",
        ],
        [
          "只查 PV 的回收策略，把它作为这两个保护键的完成条件",
          "回收策略描述申领释放后卷的处置方式，不回答此刻是否还有 Pod 使用申领或 PV 是否仍绑定。",
        ],
      ],
      answer: 0,
    },
    {
      id: "foreground-blocking-dependent",
      kind: "output",
      stem: "Deployment D1 采用前台级联删除。按 12:02 的快照，哪个直接从属对象会阻挡 D1 完成删除？",
      evidence:
        "D1：deletionTimestamp 已设置，metadata.finalizers=[foregroundDeletion]。下列三个 ReplicaSet 均在垃圾收集器缓存中。\nRS-A：ownerReferences → D1 的 UID，blockOwnerDeletion=true\nRS-B：ownerReferences → D1 的 UID，blockOwnerDeletion=false\nRS-C：与 D1 具有相同应用标签，但 ownerReferences 指向另一个 Deployment UID",
      choices: [
        [
          "RS-A 和 RS-B：同属一个 Deployment 就都会阻挡它的前台删除",
          "同属不等于阻挡。RS-B 对 D1 的属主引用没有设置 blockOwnerDeletion=true。",
        ],
        [
          "RS-C：标签相同，比 ownerReferences 指向的 UID 更能说明归属",
          "标签可跨对象复用；判断这条垃圾收集依赖要看属主引用指向哪个 UID。",
        ],
        [
          "RS-A：在缓存中且对 D1 的属主引用要求阻挡；默认后台级联不要求属主留到从属对象都消失",
          "本例有明确的 foregroundDeletion。前台删除等待符合条件的阻挡者；普通后台级联中垃圾收集器异步清理从属对象，不能把两种可见顺序混用。",
        ],
        [
          "没有阻挡者：这是 Deployment，D1 应当像默认后台删除那样先消失",
          "后台是通常的默认级联策略，但本题已经明确指定前台，且 RS-A 符合阻挡条件。",
        ],
      ],
      answer: 2,
    },
    {
      id: "namespace-content-remaining",
      kind: "output",
      stem: "命名空间里已经没有 Pod。根据 Namespace 自己的删除条件，下一步应读哪个对象？",
      evidence:
        "12:20  Namespace blue：status.phase=Terminating；最近一次 status.conditions 摘要：\nNamespaceDeletionDiscoveryFailure=False\nNamespaceContentRemaining=True：tickets.example.com 仍有 1 个实例\nNamespaceFinalizersRemaining=True：1 个实例保留 audit.example.com/export\n同一时刻在 blue 中列出 Pod：0 个。",
      choices: [
        [
          "读 blue 中剩余的 Ticket，核对其 UID、删除时间戳和 finalizer，再由负责导出的控制器团队查进展",
          "条件已经指出剩余资源种类和资源上的待处理键。Namespace 等待的不只是 Pod；先找到具体实例，而不是猜测命名空间本身坏了。",
        ],
        [
          "只读 Namespace.spec.finalizers，认定 export 一定在这个字段里",
          "NamespaceFinalizersRemaining 统计的是该命名空间剩余内容上的键，不能把它解读成 Namespace 自己的键清单。",
        ],
        [
          "把查找范围改为集群级 PV；所有 PV 都要跟随 blue 删除",
          "PV 并不属于 blue，且本次条件点名的剩余对象是 namespaced 的 Ticket。",
        ],
        [
          "再列一次 Pod；若仍是零即可确认所有命名空间内容都清完了",
          "重复同一资源类型的空结果仍然不覆盖 Ticket，也不能推翻 ContentRemaining。",
        ],
      ],
      answer: 0,
    },
    {
      id: "namespace-discovery-gap",
      kind: "case",
      stem: "另一命名空间也在 Terminating，这次没有报告剩余对象数。值班员该把哪个未知项交给平台团队？",
      evidence:
        "12:40–12:45  Namespace green 连续两次报告 NamespaceDeletionDiscoveryFailure=True，message 指向 inventory.example.com/v1。\n对应聚合 APIService 的 Available=False，reason=FailedDiscoveryCheck；能读取的核心 API 中，green 的 Pod 和 Service 均为空。",
      choices: [
        [
          "有一个 inventory 对象留有 finalizer；按一个剩余实例登记",
          "发现失败发生在取得完整资源类型清单这一步，尚无这个类型的实例计数或 finalizer 证据。",
        ],
        [
          "命名空间已空；核心 API 的列表足以代表扩展 API 的列表",
          "Pod 和 Service 的空列表只覆盖已查询的两种资源，不能替不可用的扩展 API 作答。",
        ],
        [
          "节点 kubelet 不可达；让节点团队查容器是否仍在运行",
          "FailedDiscoveryCheck 指向聚合 API 的发现路径，不是针对某个节点或容器的心跳告警。",
        ],
        [
          "资源发现尚不完整；附 group/version、条件消息与时段，请平台核对该 APIService 及其扩展 API 服务",
          "两条记录指向同一组版本。应先解释发现失败，待能完整发现资源后再核查剩余内容；当前既不能证明有实例，也不能证明为空。",
        ],
      ],
      answer: 3,
    },
  ],
};
