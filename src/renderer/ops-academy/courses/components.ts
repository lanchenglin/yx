import type { Course } from '../types.js';

export default {
  id: 'components',
  title: 'Kubernetes 组件：一个 Pod 从声明到提供服务',
  intro: '沿着一个工作负载的生命周期，分清谁保存意图、谁做决定、谁在节点上执行。题中的对象、命令记录和输出均为合成材料，不连接集群，也不需要执行命令。托管控制面可能不开放 etcd 或组件端点；缺少授权观测时应记录未知，而不是尝试直连。',
  lessons: [
    {
      id: 'api-server',
      title: '追踪 API Server 如何接受、拒绝和发布对象变化',
      goal: 'kube-apiserver 是 Kubernetes API 的入口。它识别调用者、判断操作权限，对适用的写请求执行准入与校验，并将内置资源的状态持久化到 etcd；它向客户端提供 list/watch，但不会因为接收了 Pod 就替它选节点。',
      notes: [
        '认证回答「是谁」，授权回答「能否对这个资源做这件事」。授权通过的创建请求仍可能被准入策略拒绝；纯读请求不走对象准入。',
        'list 建立集合在某个 resourceVersion 的基线，watch 接着传递变化。续订使用服务端给出的版本，不自行加一，也不用某个列表项的版本代替集合版本。',
      ],
      sources: [
        { label: 'Kubernetes：访问 API 的请求阶段', url: 'https://kubernetes.io/docs/concepts/security/controlling-access/' },
        { label: 'Kubernetes：API Server 健康端点', url: 'https://kubernetes.io/docs/reference/using-api/health-checks/' },
        { label: 'Kubernetes：集合、watch 与资源版本', url: 'https://kubernetes.io/docs/reference/using-api/api-concepts/' },
      ],
      questions: [
        {
          id: 'admission-decision', kind: 'output', stem: '根据这条创建请求的记录，为什么观察不到新的 Pod？',
          evidence: '请求阶段摘录：create pods → 身份已确认 → 授权 Allow\n准入校验：拒绝，缺少课程环境要求的用途标签\n对象存储：未写入',
          choices: [
            ['授权拒绝了创建 Pod 的权限', '授权判断请求者能否执行 create；这里已明确返回 Allow，不是拒绝发生的位置。'],
            ['准入拒绝了对象内容，因此尚无可供调度的 Pod', '调用者有创建权限，不代表所有对象内容都合规。记录停在准入，后续持久化没有发生。'],
            ['调度器没有找到合适的节点', '调度器观察已创建且未绑定的 Pod；选不出节点可以让 Pod 等待，却不能解释未写入。'],
            ['对象已送到 etcd，但存储层提交失败', '存储故障可能使写入失败，但此处请求在到达存储之前就被准入拒绝。'],
          ], answer: 1,
        },
        {
          id: 'instance-readiness', kind: 'command', stem: '要向交接班同事指出「这个 API 实例暂时不宜接收新请求」的依据，应引用哪条记录？',
          evidence: '同一实例、同一时刻的启动记录：\nGET /livez → 200 ok\nGET /readyz?verbose → 500；一项 poststarthook 尚未完成\nGET /version → 200，已返回版本元数据',
          choices: [
            ['GET /version 返回 200', '版本端点能回答一个请求，只能证明该次查询成功，不是就绪判定。'],
            ['GET /livez 返回 200', '存活检查通过，说明不能据此判定进程需要重启；它不表示初始化已经完成。'],
            ['等待 Pod 的 Ready 条件', 'Pod 的 Ready 是另一层观测；这份记录直接给出了 API 实例自身的就绪检查。'],
            ['GET /readyz?verbose 返回 500', 'readyz 判断实例是否应接收流量；HTTP 状态码是判据，verbose 中的检查项帮助人解释原因。'],
          ], answer: 3,
        },
        {
          id: 'replace-watch-baseline', kind: 'case', stem: '缓存程序仍要维护同一命名空间、同一筛选条件的完整 Pod 集合。如何解释并接续这两段记录？',
          evidence: 'list：PodList.metadata.resourceVersion="820"；两个 item 的版本分别为 "791"、"818"\n断线一段时间后：从 "820" 续订 watch → 410 Gone，历史版本已不可用',
          choices: [
            ['初次从集合版本 820 监听；遇 410 后重新列举、替换缓存，再从新集合版本监听', '820 是整个列表的一致基线。历史已过期时，重新列举才能把断线期间的新增和删除一并反映到缓存里。'],
            ['从最后一个 item 的 818 续订，并保留本地集合不变', '818 只描述该对象的最后变化；列表顺序不是整个集合的变化顺序，而且更早的版本也不能补回已失效的历史。'],
            ['把 820 加一，从 821 反复续订', 'resourceVersion 是服务端提供的续订位置；客户端不能靠算术推断下一个可用位置，也无法借此补齐事件。'],
            ['从当前时刻只收新事件，不替换旧缓存', '这能看到后续变化，但断线期间已删除且不再产生事件的对象会一直留在本地。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'etcd',
      title: '读懂 etcd 的成员、提交能力与快照时间点',
      goal: 'etcd 是 API Server 使用的一致性键值存储。Raft leader 协调日志复制，提交需要投票成员的多数派；它保存对象状态，不调度 Pod，也不负责保存应用挂载卷里的文件。',
      notes: [
        'endpoint status 报告成员角色、任期和日志进度等元数据。endpoint health 检查端点经共识路径处理请求的能力；文档示例称其为 successfully committed proposal。v3.6 客户端使用线性一致读并检查告警，不是写入一条测试业务记录。',
        'revision 是整个键空间的修订号，修改多个键的同一事务也只推进一次；version 则是单个键从本次创建起的版本计数，删除并重建后从 1 重新计数。',
        'etcdctl 面向在线端点；旧教程中的 etcdctl snapshot status 已在 3.6 移除。查看既有本地快照摘要用 etcdutl；本课不制作、导出或恢复快照。',
      ],
      sources: [
        { label: 'etcd v3.6：端点状态和健康输出', url: 'https://etcd.io/docs/v3.6/tasks/operator/how-to-check-cluster-status/' },
        { label: 'etcd v3.6.0：健康检查实现', url: 'https://github.com/etcd-io/etcd/blob/v3.6.0/etcdctl/ctlv3/command/ep_command.go' },
        { label: 'etcd v3.6：多数派与容错', url: 'https://etcd.io/docs/v3.6/faq/' },
        { label: 'etcd v3.6：无投票权的 learner', url: 'https://etcd.io/docs/v3.6/learning/design-learner/' },
        { label: 'etcd v3.6：revision 与键字段', url: 'https://etcd.io/docs/v3.6/learning/api/' },
        { label: 'etcd v3.6：已有快照的状态摘要', url: 'https://etcd.io/docs/v3.6/op-guide/recovery/#status-of-a-snapshot' },
        { label: 'etcd 3.6 发布说明：工具分工的变化', url: 'https://etcd.io/blog/2025/announcing-etcd-3.6/' },
      ],
      questions: [
        {
          id: 'status-or-health', kind: 'output', stem: '同一个端点留下两份记录。哪一句区分了成员状态与本次健康检查？',
          evidence: 'endpoint status（节选）：member-b | IS LEADER=false | RAFT TERM=9 | RAFT APPLIED INDEX=601\nendpoint health（节选）：member-b is healthy: successfully committed proposal: took = 4ms',
          choices: [
            ['状态表有 applied index，就足以替代健康检查', '已应用的日志位置是成员元数据，即使能读取它，也不能单凭该位置证明当前请求能经共识路径完成。'],
            ['只有 leader 会通过 health，因此状态表的角色一定过时', '投票 follower 也可以正常处理客户端请求；健康端点不等于 Raft leader。'],
            ['第一份列出角色和进度；第二份表明该端点当时通过了共识路径健康检查', '这是一次有时点、有范围的检查，不是持久写入测试键，也不代表所有端点或未来请求都健康。'],
            ['4ms 就是该集群所有写请求的延迟上限', 'took 是这一次端点检查的观测值，不能替代写延迟分布或服务承诺。'],
          ], answer: 2,
        },
        {
          id: 'count-votes', kind: 'case', stem: '成员配置没有变化。仅就 Raft 的提交门槛，哪种计数正确？',
          evidence: '成员角色：A=leader（投票），B、C=follower（投票），D=learner（不投票）\n此刻 A、B、D 可相互通信；C 暂无观测。',
          choices: [
            ['A 与 B 可构成 3 个投票成员中的多数；D 不计票', '3 个投票成员的多数是 2。这里讨论的是具备提交所需的票数，不是断言一项具体请求已经提交。'],
            ['必须等 A、B、C 三票齐全', '这是全票规则；Raft 的正常提交不要求每一个投票成员都响应。'],
            ['A 与 D 即足够，因为 D 也复制日志', 'learner 可以学习日志，但复制数据不赋予投票权；A 与 D 只有一票。'],
            ['只要 A 仍标为 leader，A 自己即可提交', 'leader 负责协调复制，身份并不能把一票变成多数票。'],
          ], answer: 0,
        },
        {
          id: 'read-snapshot-status', kind: 'command', stem: '哪条档案注释正确描述了工具、观测对象和数字的含义？',
          evidence: '离线练习夹的 v3.6 命令记录：etcdutl snapshot status lesson.db -w table\nHASH      REVISION   TOTAL KEYS\n19ab03ee  650        18\n另附同一时点的虚构单键元数据：create_revision=610，mod_revision=642，version=3',
          choices: [
            ['650 是该键经历的修改次数，3 是整个库的修订号', '两者范围相反：650 是快照的库修订号，3 是这一个键自本次创建起的版本。'],
            ['在 v3.6 应把命令改成 etcdctl snapshot status 才能离线读文件', '这是旧版命令名；3.6 已移除 etcdctl 的该子命令，离线摘要由 etcdutl 读取。'],
            ['有 HASH 就表明当前在线集群已成功恢复到 650', '摘要只描述这个快照文件，没有读取在线集群或验证恢复结果。'],
            ['etcdutl 读到快照位于修订 650；该键最后修改于 642，键版本为 3', '一个键可以在其他键变化时保持不变。文件摘要和单键元数据并不冲突，也不需要做恢复。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'scheduler',
      title: '判断 Scheduler 为什么选择或排除一个节点',
      goal: 'kube-scheduler 观察尚未绑定节点的 Pod，先依照硬约束过滤，再为可行节点打分，最后向 API Server 提交绑定。绑定只决定去哪里；启动容器由目标节点的 kubelet 协调。',
      notes: ['资源可行性看 Pod 的有效资源请求与节点可分配且尚未被请求的资源，不以某一刻的 CPU 使用率代替。', 'required 约束不满足会排除候选；preferred 影响可行节点的相对分数，不能让被排除的节点重新入选。'],
      sources: [
        { label: 'Kubernetes：过滤、打分与绑定', url: 'https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/' },
        { label: 'Kubernetes：容器与 Pod 的资源请求', url: 'https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/' },
        { label: 'Kubernetes：节点选择与亲和性', url: 'https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/' },
      ],
      questions: [
        {
          id: 'filter-before-score', kind: 'case', stem: '除表中条件外没有其他约束。调度器应将哪个节点送入打分阶段？',
          evidence: 'Pod：有效 CPU 请求 800m；必须 disk=ssd；偏好 zone=east\n节点   标签               尚可承接的 CPU 请求\nA      disk=ssd zone=west   1000m\nB      disk=ssd zone=east    500m\nC      disk=hdd zone=east   1200m',
          choices: [
            ['B，因为它同时满足磁盘要求和区域偏好', 'B 的区域符合偏好，但 500m 低于 800m 的请求；它在打分前已经被过滤。'],
            ['A，因为它满足两个硬条件，而区域只是偏好', 'A 有足够 CPU 且磁盘符合要求；即使不是首选区域，它仍是唯一可行节点。'],
            ['C，因为它的可用 CPU 最多', 'CPU 富余不能抵消必须使用 SSD 的要求；C 的磁盘标签不匹配。'],
            ['没有节点，因为三个条件都必须同时满足', '把偏好当成了硬约束。区域偏好只在有可行节点后参与打分。'],
          ], answer: 1,
        },
        {
          id: 'bind-vs-start', kind: 'output', stem: '哪一个里程碑已经完成？',
          evidence: '事件：Normal Scheduled，default-scheduler 成功将 Pod 分配给 node-blue\nPod.spec.nodeName=node-blue；phase=Pending；尚无容器启动记录',
          choices: [
            ['工作负载已通过 readinessProbe', '就绪是容器启动后的应用层条件；记录中连启动都还未确认。'],
            ['调度仍在等待选择第一个节点', 'Scheduled 事件和已填写的 nodeName 都表明这一步已经结束，不能只凭 Pending 判断。'],
            ['节点选择与绑定已完成，容器是否启动仍未知', '调度结果已提交给 API；Pending 还可能覆盖节点准备卷、网络或镜像所花的时间。'],
            ['镜像已在 node-blue 解包', '调度器并不拉取镜像；要证明解包，需要节点运行时一侧的记录。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'controller-manager',
      title: '沿对象所有权追踪 Controller Manager 的调谐',
      goal: 'kube-controller-manager 运行多个控制器。每个控制器通过 API 观察相关对象，把当前状态逐步拉向期望状态；Deployment 管 ReplicaSet，ReplicaSet 管副本数，它们不直接在节点上运行容器。',
      notes: ['调谐是持续观察与修正，不是一次同步调用。spec 是期望，status 是控制器最近报告的观察，不承诺立刻相等。', '高可用配置可通过 Kubernetes Lease 协调哪个组件实例承担主职责；这不是 etcd 成员之间的 Raft 选举。'],
      sources: [
        { label: 'Kubernetes：控制循环', url: 'https://kubernetes.io/docs/concepts/architecture/controller/' },
        { label: 'Kubernetes：Deployment 与 ReplicaSet', url: 'https://kubernetes.io/docs/concepts/workloads/controllers/deployment/' },
        { label: 'Kubernetes：Deployment 状态字段', url: 'https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/deployment-v1/' },
        { label: 'Kubernetes：心跳和组件选主使用的 Lease', url: 'https://kubernetes.io/docs/concepts/architecture/leases/' },
      ],
      questions: [
        {
          id: 'replicaset-reconcile', kind: 'case', stem: '无滚动更新。为了补足副本，哪一层应首先根据副本差额请求新建 Pod？',
          evidence: 'Deployment atlas → 当前 ReplicaSet atlas-a（期望 3）\n控制器缓存已观察到：归属 atlas-a 的非终止活动 Pod 只有 2 个。',
          choices: [
            ['ReplicaSet 控制器通过 API 请求创建一个新的 Pod 对象', '已有 ReplicaSet 的期望是 3，实际为 2；该控制器负责补出缺少的副本，之后才有 Pod 可供调度。'],
            ['Deployment 控制器直接选定节点并启动容器', 'Deployment 控制器管理 ReplicaSet 及发布进度；选节点与运行容器不在这一层。'],
            ['scheduler 根据 Deployment 少一个副本自行创建 Pod', 'scheduler 消费已经存在的未绑定 Pod，不根据 Deployment 的差额生成新的对象。'],
            ['kubelet 在原容器旁再启动一份并将它算作第三个 Pod', 'kubelet 负责本节点上已交给它的 Pod；多启动容器不等于补出一个有独立身份的 Pod 副本。'],
          ], answer: 0,
        },
        {
          id: 'status-generation', kind: 'output', stem: '这份 Deployment 摘要能支持哪一条发布结论？',
          evidence: 'metadata.generation: 8\nspec.replicas: 3\nstatus.observedGeneration: 7\nstatus.availableReplicas: 3',
          choices: [
            ['第 8 代发布成功，因为可用数等于期望数', '计数相等不表示这些副本已反映最新 spec；status 标记的观察代数仍是 7。'],
            ['控制器已永久停止，因为两个代数不同', '一次采样有代差只说明该状态尚未反映新一代；不能据此判定控制器永久停机。'],
            ['还需要 1 个副本，因为 8 与 7 相差 1', 'generation 是期望状态的代标记，不是副本数，差值不能转换成 Pod 数量。'],
            ['不能用这份 status 确认第 8 代；需要对应第 8 代的后续状态和发布条件', 'observedGeneration 是控制器已观察的代数。先对齐代数，再看更新副本、可用数及发布条件。'],
          ], answer: 3,
        },
        {
          id: 'leader-lease', kind: 'output', stem: '两份交接记录中的 leader 名称不同，是否矛盾？',
          evidence: '已启用组件选主；kube-system/kube-controller-manager Lease 正在续约：holderIdentity=manager-b\netcd 成员状态同时报告：member-a 为 Raft leader',
          choices: [
            ['矛盾，存储 leader 必须与控制器实例同名', '这里的选举参与者都不同：一个是控制器管理器实例，一个是 etcd 投票成员。'],
            ['不矛盾，Lease 协调控制器实例，Raft leader 协调存储复制', 'manager-b 在更新组件选主记录；member-a 领导的是 etcd 共识组，两者完全可以同时成立。'],
            ['Lease 是节点心跳，所以只能说明 manager-b 所在节点就绪', '节点心跳通常位于 kube-node-lease；此处给定的对象是控制器管理器的选主 Lease。'],
            ['只要续约成功就证明所有副本都已调谐完毕', '续约记录的是持有者，不包含任何一个 Deployment 的发布或收敛结果。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'kubelet',
      title: '从探针、容器重启和心跳识别 kubelet 的工作',
      goal: 'kubelet 是每个节点上的代理。它根据交给本节点的 PodSpec 调用运行时维持容器、执行探针，并经 API 上报 Pod 与节点状态；它不决定整个集群要运行多少个副本。',
      notes: ['同一 Pod 内的容器可以重启而不更换 Pod UID；替代副本则是新的 Pod 对象。', '应用 readiness、容器 liveness 与节点 Lease 的观测范围不同：分别对应接流量、容器存活和节点心跳。'],
      sources: [
        { label: 'Kubernetes：kubelet 与其他核心组件', url: 'https://kubernetes.io/docs/concepts/overview/components/' },
        { label: 'Kubernetes：Pod 身份与容器生命周期', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/' },
        { label: 'Kubernetes：存活、就绪和启动探针', url: 'https://kubernetes.io/docs/concepts/workloads/pods/probes/' },
        { label: 'Kubernetes：节点心跳', url: 'https://kubernetes.io/docs/concepts/architecture/nodes/#node-heartbeats' },
      ],
      questions: [
        {
          id: 'readiness-only', kind: 'output', stem: '按探针本身的语义，为什么这里没有容器重启？',
          evidence: 'kubelet 记录：readinessProbe 失败次数已达阈值；livenessProbe 成功\n容器仍为 Running，Pod Ready=False，restartCount=0',
          choices: [
            ['readinessProbe 只在容器退出后运行', '就绪探针在运行中的容器上也会执行，才能及时改变 Ready 状态。'],
            ['两种探针互相抵消，所以 Pod 仍应为 Ready', '存活与就绪独立判断，存活通过不会抵消就绪失败。'],
            ['就绪失败改变接收常规 Service 流量的资格，本身不触发重启', 'kubelet 已将 Pod 报为未就绪，容器可继续运行并再次接受探测；这是与存活失败的关键区别。'],
            ['需要 scheduler 对这个 Pod 再执行一次调度', '已绑定 Pod 的容器探针由本节点处理；调度器并不决定是否因探针重启容器。'],
          ], answer: 2,
        },
        {
          id: 'container-identity', kind: 'output', stem: '这两条摘要反映了哪一种替换？',
          evidence: '09:10 Pod UID=pod-amber，容器 id=ctr-one，restartCount=0\n09:13 Pod UID=pod-amber，容器 id=ctr-two，restartCount=1\n同一节点，Pod 的 restartPolicy=Always；旧容器已退出。',
          choices: [
            ['同一 Pod 内，kubelet 按策略让运行时重新启动该容器', 'Pod UID 保持不变，容器实例 ID 改变且重启计数增加，符合节点侧重启而非副本替换。'],
            ['ReplicaSet 删除旧 Pod 后创建同名替身', '新建的 Pod 即便复用名称也会得到新的 UID，与记录不符。'],
            ['scheduler 把同一 Pod 无缝迁移到另一节点', '记录明确是同一节点；已绑定的 Pod 不靠再次调度迁移身份。'],
            ['应用只在同一容器里重启了一个子进程', '子进程重启无需更换容器 ID，也不会单独让 Kubernetes 容器重启计数加一。'],
          ], answer: 0,
        },
        {
          id: 'node-heartbeat', kind: 'case', stem: '值班摘要中只有这一项持续更新。它能直接证明什么？',
          evidence: 'namespace=kube-node-lease，name=node-blue\nspec.renewTime：12:01:00Z → 12:01:10Z',
          choices: [
            ['该节点的每个业务容器都已就绪', '节点 Lease 不含逐个容器的探针结果；应另看对应 Pod 的条件。'],
            ['node-blue 当选了调度器 leader', '组件选主可以用 Lease，但这不是调度器的选主对象。'],
            ['该节点的所有 CSI 卷均已挂载成功', '挂载是否成功需要卷和 Pod 事件；节点 Lease 里没有挂载结果。'],
            ['API 中记录到了该节点新的心跳', 'kubelet 更新与节点同名的 Lease；这是一种节点可用性信号，而非整个节点或其应用的完整健康证明。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'container-runtime',
      title: '区分 CRI 的镜像服务与容器运行时服务',
      goal: '容器运行时（如 containerd、CRI-O）在节点上准备 Pod 沙箱、管理镜像并执行容器。kubelet 是 CRI 的 gRPC 客户端，运行时实现服务端；CRI 是协议，不是调度器，也不是某一种镜像格式。',
      notes: ['Pod 沙箱为一组容器准备共享运行环境。创建沙箱、创建容器和启动容器属于运行时服务；镜像拉取属于镜像服务。', 'Kubernetes 1.26 及以上版本的 kubelet 要求 CRI v1。运行时进程存在，不等于 kubelet 找到了兼容的服务端接口。'],
      sources: [
        { label: 'Kubernetes：CRI 协议和版本要求', url: 'https://kubernetes.io/docs/concepts/containers/cri/' },
        { label: 'Kubernetes：镜像拉取与退避', url: 'https://kubernetes.io/docs/concepts/containers/images/' },
        { label: 'Kubernetes：容器运行时与 kubelet', url: 'https://kubernetes.io/docs/concepts/overview/components/' },
      ],
      questions: [
        {
          id: 'image-before-start', kind: 'output', stem: '已经完成和仍在等待的步骤分别是什么？',
          evidence: 'Pod 已绑定；RuntimeService.RunPodSandbox → OK\nImageService.PullImage → 未找到指定标签\n应用容器 Waiting: ImagePullBackOff；未记录 StartContainer',
          choices: [
            ['容器已启动，等待的是应用就绪探针', '记录尚未到 StartContainer，就绪探针不能解释镜像标签找不到。'],
            ['沙箱已准备好，应用镜像拉取失败，正在退避等待重试', '沙箱成功并不代表应用镜像存在；ImagePullBackOff 描述拉取失败后的等待，而不是应用进程退了。'],
            ['容器已经退出，正在按 restartPolicy 重启', '这里没有应用容器启动记录，也没有终止状态；错误来自镜像服务。'],
            ['节点尚未选定，镜像服务正在决定落点', 'Pod 已绑定到节点，镜像服务负责镜像操作，不参与调度决策。'],
          ], answer: 1,
        },
        {
          id: 'runtime-contract', kind: 'case', stem: '只按这份兼容性清单，最先应核对哪个接口？',
          evidence: '新节点：kubelet v1.30；已连接配置的运行时端点\n该端点只提供旧版 CRI v1alpha2，调用 runtime.v1.RuntimeService 时返回 Unimplemented；节点尚未注册。',
          choices: [
            ['注册中心是否支持应用镜像索引', '这影响镜像解析，但这里是在请求 CRI 服务版本，还未到镜像拉取。'],
            ['etcd 的服务端版本号是否也是 v1.30', 'etcd 和 Kubernetes 有独立的版本体系；这条报错来自节点本地 CRI 接口。'],
            ['运行时端点是否为 kubelet 实现 CRI v1', '1.26 及以后的 kubelet 要求运行时支持 CRI v1；传输连接成功不表示服务方法或版本兼容。'],
            ['CSI 驱动是否发布了 NodePublishVolume 方法', 'CSI 是存储接口；即便卷插件正常，也不能提供缺失的 CRI RuntimeService。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'service-proxy',
      title: '把 Service 和 EndpointSlice 对应到实际转发路径',
      goal: 'Service 描述稳定入口，EndpointSlice 描述后端地址与端口。kube-proxy 观察两类对象，在节点上维护将 Service 流量引向可用后端的转发规则；有些实现提供等价转发，可取代 kube-proxy。',
      notes: ['kube-proxy 负责让转发规则跟上 API 状态，不必作为用户态进程中转每一个包。DNS 名称解析和后端应用监听端口是另外两层。', '带 selector 的普通 Service 由控制器根据匹配 Pod 更新 EndpointSlice；不要把稳定的 ClusterIP 当成某个 Pod 的永久 IP。'],
      sources: [
        { label: 'Kubernetes：Service、选择器与端口', url: 'https://kubernetes.io/docs/concepts/services-networking/service/' },
        { label: 'Kubernetes：虚拟 IP 和 Service 代理', url: 'https://kubernetes.io/docs/reference/networking/virtual-ips/' },
        { label: 'Kubernetes：可替代的 Service 代理实现', url: 'https://kubernetes.io/docs/concepts/services-networking/' },
      ],
      questions: [
        {
          id: 'service-port-map', kind: 'output', stem: '从这个普通 ClusterIP Service 发起的新连接，哪组「入口 → 后端」符合配置？',
          evidence: 'Service web：clusterIP=10.96.0.12，port=80/TCP，targetPort=8080\nEndpointSlice web-a：address=10.244.1.7，port=8080/TCP，ready=true（唯一后端）',
          choices: [
            ['10.96.0.12:80 → 10.244.1.7:8080', '入口是 ClusterIP 与 Service port 的组合，后端地址及实际端口由 EndpointSlice 给出。'],
            ['10.96.0.12:8080 → 10.244.1.7:80', '把入口 port 和后端 targetPort 对调了；这并不是声明的映射。'],
            ['10.244.1.7:80 → 10.96.0.12:8080', '把 Pod 地址当作虚拟入口，方向和端口都不符合这条 Service 路径。'],
            ['10.96.0.12:80 → CoreDNS:53', 'CoreDNS 可帮助发现 Service 名称，但业务 TCP 连接不会因此转交给 DNS 端口。'],
          ], answer: 0,
        },
        {
          id: 'empty-selection', kind: 'case', stem: '普通 Service 名称可以解析，但控制器已同步的 EndpointSlice 没有后端。哪组字段直接解释了这一点？',
          evidence: '同一命名空间内，Service.selector 为 app=reader\n仅有的两个 Pod 均 Ready=True；两者标签都是 app=viewer\nDNS 中已有该 Service 的 ClusterIP 记录。',
          choices: [
            ['DNS 记录有 ClusterIP，说明必然有就绪后端', '普通 Service 名称可以在后端集合为空时仍解析到 ClusterIP，不能据此推导有后端。'],
            ['Pod 已 Ready，意味着任何 Service 都会自动选到它们', 'Ready 不是服务归属条件；Pod 必须先被这个 selector 选中。'],
            ['kube-proxy 要先接收一次业务请求，才会创建 EndpointSlice', '根据选择器维护 EndpointSlice 的是控制器，kube-proxy 是该信息的消费者。'],
            ['selector 与 Pod 标签不匹配；没有 Pod 成为该 Service 的候选后端', 'reader 不等于 viewer，即使两个 Pod 都就绪，选择器仍产生空集合。'],
          ], answer: 3,
        },
        {
          id: 'proxy-replacement', kind: 'case', stem: '平台架构清单没有 kube-proxy Pod。哪一项最能说明这并非组件遗漏？',
          evidence: '清单注明：已启用替代 Service 代理；节点代理订阅 Service 与 EndpointSlice，并为虚拟 IP 维护转发表。',
          choices: [
            ['只要集群有 CoreDNS，就无需任何转发实现', 'CoreDNS 返回名称解析结果，不负责把发往虚拟 IP 的业务包转到后端。'],
            ['替代代理已经承担了同一类转发职责', '这里给出了具体实现及其输入输出；kube-proxy 是默认实现，不是实现 Service 数据转发的唯一选择。'],
            ['每个 CNI 插件都会自动替代 kube-proxy', '基础 Pod 网络与 Service 代理是不同职责；应以该实现明确支持并启用的能力为准。'],
            ['API Server 会接管每个发往 ClusterIP 的业务包', '它提供 Service 和 EndpointSlice 等控制信息，不是这些业务包经过的数据路径。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'cluster-dns',
      title: '用 CoreDNS 的回答区分名称发现与后端连通',
      goal: 'CoreDNS 常作为集群 DNS 运行，通过 Kubernetes 插件按 Service 等对象提供名称解析，也可把集群域外的查询转给上游。它返回地址等 DNS 记录，不负责把业务连接转发到后端。',
      notes: ['默认的 Pod DNS 搜索列表包含自己的命名空间；跨命名空间使用带命名空间的名称。集群域可配置，本关示例为 cluster.local。', '普通 Service 通常解析到 ClusterIP；带选择器的无头 Service（clusterIP: None）可以直接返回后端 Pod 地址。解析成功不是应用健康证明。'],
      sources: [
        { label: 'Kubernetes：Pod 与 Service 的 DNS 记录', url: 'https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/' },
        { label: 'Kubernetes：CoreDNS 插件与转发配置', url: 'https://kubernetes.io/docs/tasks/administer-cluster/dns-custom-nameservers/' },
      ],
      questions: [
        {
          id: 'namespace-search', kind: 'command', stem: '四条命令都是离线讲义里的 DNS 查询示例。哪条明确指定了目标 Service，且不依赖搜索后缀？',
          evidence: '调用方 namespace=ui；目标 Service 名称=catalog，namespace=data；集群域=cluster.local。',
          choices: [
            ['nslookup catalog', '裸名称依赖搜索列表，默认先找调用方的 ui 命名空间，未明确指定 data。'],
            ['nslookup data.catalog.svc.cluster.local.', '把 Service 名和命名空间颠倒了；这表示 catalog 命名空间里的 data 服务。'],
            ['nslookup catalog.data.svc.cluster.local.', '完整名称按 服务.命名空间.svc.集群域 排列；末尾的点表示绝对域名，不再拼搜索后缀。'],
            ['nslookup catalog.ui.svc.cluster.local.', '这是绝对名称但指向 ui 命名空间，而目标 Service 在 data。'],
          ], answer: 2,
        },
        {
          id: 'headless-records', kind: 'output', stem: '为什么同一个名称的回答中有两个 Pod IP，而不是一个虚拟 IP？',
          evidence: 'Service index：clusterIP=None；selector=app:index\n就绪后端：10.244.1.9、10.244.2.4\nDNS A 回答：index.data.svc.cluster.local. → 10.244.1.9、10.244.2.4',
          choices: [
            ['它是无头 Service，DNS 直接公布后端地址供客户端使用', 'clusterIP=None 表示没有这个 Service 的虚拟入口；本例中两个就绪后端分别对应两条 A 记录。'],
            ['这是普通 ClusterIP Service 的双栈地址', '两个地址都是 IPv4 且与后端吻合，而对象明确没有 ClusterIP。'],
            ['每个 CoreDNS 副本都会在回答里附上自身 IP', '回答中的地址来自服务发现记录；DNS 服务副本数与目标后端数量没有这种对应关系。'],
            ['kube-proxy 把业务流量分配结果回写到了 DNS', '转发规则处理流量，不会逐连接向 DNS 注册后端选择结果。'],
          ], answer: 0,
        },
        {
          id: 'dns-forwarding', kind: 'output', stem: '课程记录里只有集群域外的名字解析失败，第一处有直接证据的边界在哪里？',
          evidence: 'Corefile 节选：kubernetes cluster.local；forward . /etc/resolv.conf\n集群服务名 → NOERROR 且有 A 回答\n外部示例名 → SERVFAIL；CoreDNS 日志摘要：forward 到上游时超时',
          choices: [
            ['Pod 的调度绑定阶段', '记录里已有 DNS 响应且点明上游转发超时，没有 Pod 等待选节点的证据。'],
            ['外部应用处理 HTTP 的阶段', 'DNS 解析尚未成功，不能从这份记录断言应用已接到请求或响应超时。'],
            ['所有集群内部服务发现都不可用', '内部名称已有成功回答，与「所有内部发现都不可用」矛盾。'],
            ['CoreDNS 处理外部查询时的上游转发路径', '日志将问题定位到转发等待上游这一步；还不能区分是链路还是上游服务本身。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'cni',
      title: '辨认 CNI 在 Pod 联网与网络策略中的边界',
      goal: 'CNI（容器网络接口）约定运行时如何调用网络插件；典型实现会为普通 Pod 沙箱接入网络、分配或取得地址，并建立所需路径。能否执行 NetworkPolicy 或替代 Service 代理，取决于所选网络实现。',
      notes: ['一个普通 Pod 内的容器共享 Pod 网络命名空间、地址与端口空间，并非每个应用容器各占一个 Pod IP。', 'NetworkPolicy 对象被 API 接受与网络实现实际执行策略是两件事；判断执行能力应读平台的能力说明，而非只数对象。'],
      sources: [
        { label: 'Kubernetes：运行时与 CNI 网络插件', url: 'https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/' },
        { label: 'Kubernetes：Pod 的共享网络', url: 'https://kubernetes.io/docs/concepts/workloads/pods/' },
        { label: 'Kubernetes：NetworkPolicy 的实现前提', url: 'https://kubernetes.io/docs/concepts/services-networking/network-policies/' },
      ],
      questions: [
        {
          id: 'sandbox-network', kind: 'output', stem: '这份节点侧记录把失败定位到了哪一步？',
          evidence: 'Pod 已绑定到 node-green\nkubelet → 运行时：RunPodSandbox\n运行时摘要：配置 Pod 网络失败，网络插件报告未能分配 Pod IP；应用容器尚未创建',
          choices: [
            ['Scheduler 在按节点亲和性打分', 'Pod 已绑定，且错误发生在节点处理 RunPodSandbox 时，不是候选打分阶段。'],
            ['运行时在为沙箱调用网络插件准备 Pod 网络', '网络插件报告的是地址分配阶段的问题；单凭这行不能断言地址池一定耗尽，更不能推断应用代码出错。'],
            ['CoreDNS 在为已经运行的应用解析服务名', '记录发生在应用容器创建之前，且失败是 Pod 网络配置，不是 DNS 查询。'],
            ['CSI 在给 Pod 发布持久卷', '卷发布关联存储接口和卷事件；此处明确指向网络插件与 Pod 地址。'],
          ], answer: 1,
        },
        {
          id: 'shared-pod-network', kind: 'case', stem: '为什么清单中没有为 sidecar 单列一个 Pod IP？',
          evidence: '普通 Linux Pod，hostNetwork=false；同一个 Pod 的 containers=[app, sidecar]。平台清单为该 Pod 登记了一个 IPv4 地址。',
          choices: [
            ['sidecar 只有创建自己的 Service 才能获得网络', 'Service 为客户端提供入口；是否创建 Service 不改变同一 Pod 内容器共享网络的事实。'],
            ['第二个容器一定是尚未联网的独立 Pod', '它们同属一份 PodSpec；容器个数不是 Pod 个数。'],
            ['两个容器共享 Pod 网络命名空间，可用 localhost 与不同监听端口通信', 'Pod 网络按共享环境提供；同一 Pod 内不仅共享地址，也共享端口空间，因此监听端口还要避免冲突。'],
            ['CNI 根据每个容器名称返回独立 DNS 地址', 'DNS 名称不是给容器分配 Pod IP 的机制；CNI 也不负责这种命名。'],
          ], answer: 2,
        },
        {
          id: 'policy-capability', kind: 'case', stem: '仅依据平台交接材料，能否给这项网络策略的执行能力打勾？',
          evidence: '清单：NetworkPolicy 对象已保存；当前网络实现只提供基础 Pod 联网，明确不支持 NetworkPolicy，且无其他策略执行器。',
          choices: [
            ['可以，API 返回创建成功就表示数据面已执行', 'API 持久化的是期望状态；它本身不安装或执行网络流量规则。'],
            ['可以，CoreDNS 会按每个 NetworkPolicy 筛选业务连接', 'DNS 服务解析名称，不是通用网络策略执行器。'],
            ['可以，标准 kube-proxy 会自动实现所有 Pod 出入站策略', 'Service 代理关注虚拟入口到后端的转发；不能据此假设它执行 NetworkPolicy。'],
            ['不能，只有策略对象而没有支持该能力的网络实现', '题目明确缺少执行器，因此不能把声明记为已落实；这个判断依据能力清单，无需发起流量测试。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'csi',
      title: '按 PVC、PV 和节点事件定位 CSI 的工作阶段',
      goal: 'CSI（容器存储接口）让 Kubernetes 与存储驱动协作。动态供给时，外部制备器观察 PVC 并调用驱动创建卷；Pod 使用卷时，kubelet 调用节点侧驱动把卷提供给该 Pod。PVC 绑定不等于卷已挂载。',
      notes: ['StorageClass 的 provisioner 标识供给实现，volumeBindingMode 影响供给或绑定的时机。WaitForFirstConsumer 让调度约束和存储拓扑能一起考虑。', '跟踪三个不同事实：PVC 申请什么，PV 与哪个 PVC 绑定，节点是否已把卷交给 Pod 使用。后一步失败不自动推翻前一步。'],
      sources: [
        { label: 'Kubernetes：StorageClass 与绑定模式', url: 'https://kubernetes.io/docs/concepts/storage/storage-classes/' },
        { label: 'Kubernetes：PV、PVC 与绑定', url: 'https://kubernetes.io/docs/concepts/storage/persistent-volumes/' },
        { label: 'Kubernetes CSI：外部制备器', url: 'https://kubernetes-csi.github.io/docs/external-provisioner.html' },
        { label: 'Kubernetes CSI：驱动向 kubelet 注册及节点调用', url: 'https://kubernetes-csi.github.io/docs/node-driver-registrar.html' },
      ],
      questions: [
        {
          id: 'first-consumer', kind: 'output', stem: '为什么这个 Pending 状态本身不足以判定驱动故障？',
          evidence: 'PVC archive：Pending\nStorageClass：volumeBindingMode=WaitForFirstConsumer\n事件：waiting for first consumer to be created before binding\n尚无 Pod 引用该 PVC。',
          choices: [
            ['该策略本就让绑定或供给等待消费 Pod，以便考虑其调度拓扑', '目前没有消费 Pod，与等待事件吻合；这能解释此刻的 Pending，但也不是后端未来一定成功的承诺。'],
            ['只要 PVC 是 Pending，就说明节点挂载已失败', '挂载发生在 Pod 使用卷时；这里连消费 Pod 都还没有。'],
            ['所有 PVC 都必须等 Pod 启动后才能选择 PV', '等待时机取决于绑定模式；Immediate 并不是这个行为，也不要求先启动容器。'],
            ['Pending 表示 PV 与 PVC 已绑定，只是在等待 DNS 名称', '已绑定的 PVC 会报告 Bound；DNS 不是卷绑定的前置步骤。'],
          ], answer: 0,
        },
        {
          id: 'provisioner-role', kind: 'case', stem: '动态供给记录中的「观察 PVC → CreateVolume → 登记 PV」最符合哪个协作关系？',
          evidence: 'StorageClass.provisioner 指向该 CSI 驱动；存储后端同意创建卷。尚无节点侧挂载记录。',
          choices: [
            ['kubelet 看到待供给 PVC 后，通过 CRI 拉取一个卷', 'CRI 处理容器和镜像；节点上的 kubelet 使用 CSI 卷，不承担这一 PVC 供给循环。'],
            ['etcd 发现 PVC 后直接在存储后端创建应用磁盘', 'etcd 保存 API 对象，不驱动供应商的存储后端。'],
            ['外部制备器观察 PVC，调用 CSI 驱动制备卷，并创建代表该卷的 PV 对象', '这正是控制器侧的动态供给；创建了 PV 仍不能证明某节点已把卷提供给容器。'],
            ['调度器以 NodePublishVolume 生成新的 PV', '调度器可参与考虑卷拓扑；NodePublishVolume 是节点使用已有卷的步骤，不负责新建 PV。'],
          ], answer: 2,
        },
        {
          id: 'node-publish', kind: 'output', stem: '这一组事实将尚未完成的工作定位在哪一侧？',
          evidence: 'PVC=Bound，关联 PV=vol-amber；Pod.spec.nodeName=node-blue\n节点事件：FailedMount；CSI NodePublishVolume 返回错误；应用容器尚未开始',
          choices: [
            ['控制器还没能为 PVC 找到 PV', 'Bound 加上已关联的 PV 表明绑定已发生；绑定不能担保节点后续使用成功。'],
            ['kubelet 与节点侧 CSI 驱动将已有卷提供给 Pod 的阶段', 'NodePublishVolume 是节点调用。错误限定了排查阶段，但没有足够信息断定是设备、路径还是存储后端的具体问题。'],
            ['调度器仍未决定 Pod 去哪个节点', 'nodeName 已给出，并且该节点已经报告卷事件，说明观察点在绑定之后。'],
            ['应用进程已启动但读写文件时报错', '应用还未开始；此处错误来自节点卷准备阶段，不是进程的文件操作结果。'],
          ], answer: 1,
        },
      ],
    },
  ],
} satisfies Course;
