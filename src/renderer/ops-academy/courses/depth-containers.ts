import type { Lesson, Question } from '../types.js';

const kubectlGet = { label: 'kubectl get：按名查询、自定义列与 JSONPath', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/' };
export const containerSources: Record<string, Lesson['sources']> = {
  'kubernetes/container-logs': [kubectlGet],
  'components/scheduler': [kubectlGet],
  'kubernetes/rollout': [{
    label: 'Kubernetes API：DeploymentStatus 的 observedGeneration 与各类副本计数',
    url: 'https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/deployment-v1/#DeploymentStatus',
  }],
};

export const containerDepth: Record<string, Question[]> = {
  'docker/exited-volume-evidence': [
    {
      id: 'recover-mount-lookup', kind: 'command',
      stem: '交班单把卷名留空了。同事按容器名猜卷名，得到下面的错误。要先查明 /out 究竟是什么类型的挂载、若为卷又叫什么，只读哪一项？',
      evidence: '模拟记录：同一引擎，容器 proof-export 仍存在；/out 是一个挂载点。\ndocker volume inspect proof-export → no such volume',
      choices: [
        ["docker inspect --type container --format '{{.State.ExitCode}}' proof-export", '退出码能说明进程怎样退出，不能把容器内目录对应到卷名。'],
        ["docker volume inspect --format '{{.Driver}}' proof-export", '仍按刚才猜错的名字查卷；改变输出字段不会改变查询对象。'],
        [`docker inspect --type container --format '{{range .Mounts}}{{if eq .Destination "/out"}}{{.Type}} {{.Name}}{{end}}{{end}}' proof-export`, '从已知容器按目标路径找实际挂载；只有 Type 为 volume 时，才把这一项的 Name 当作卷名。'],
        ["docker volume ls --format '{{.Name}}'", '卷名清单没有容器内的目标路径，即使有相似名字也不能确定哪个挂到 /out。'],
      ], answer: 2,
    },
    {
      id: 'nested-export-mounts', kind: 'output',
      stem: '导出器按下面两个绝对路径写文件，路径中没有符号链接。若两次写入都成功，两份文件分别会落在哪个卷？',
      evidence: '模拟容器 proof-export 的 Mounts（完整清单）\nType    Name          Destination   RW\nvolume  proof_pages   /out          true\nvolume  proof_drafts  /out/drafts   true\n清单：/out/P24.list；草稿：/out/drafts/P24.pdf',
      choices: [
        ['清单在 proof_pages，草稿在 proof_drafts', '清单直接在 /out 下；进入 drafts 后已跨入另一个挂载点，应按更具体的路径归属。'],
        ['两份都在 proof_pages', '外层卷挂在 /out，并不接收容器经嵌套挂载 /out/drafts 所做的写入。'],
        ['草稿在两个卷各有一份', '嵌套挂载会遮住外层卷在该处原有的内容，不会向两个卷镜像写入。'],
        ['清单在容器可写层，只有草稿进入卷', '/out 本身就是卷的挂载点，不能把直接写在该目录下的清单计入容器可写层。'],
      ], answer: 0,
    },
    {
      id: 'seeded-volume-file', kind: 'case',
      stem: '核验员先前在输出卷里见到了一张样张。你只能读下面的记录。“导出器本次生成了样张”还有什么解释没有排除？',
      evidence: '模拟建档：首次挂载前 proof_pages 是空卷；镜像的 /out 里原有 sample.pdf。\n创建容器时挂到 /out，未禁用 Docker 的默认卷内容复制。任务退出后，核验单只记录卷中存在 sample.pdf。',
      choices: [
        ['卷本来为空，所以该文件只能由本次应用写入', '空卷正好满足默认复制的前提，不能排除应用进程以外的文件来源。'],
        ['源文件一定还只在镜像中，因为卷总会遮住目录而不复制', '已有内容的卷会遮住原目录；新挂上的空卷默认还会用原目录内容初始化。'],
        ['能确定导出器没有碰过这个文件', '默认复制能解释文件的来源，却不能证明任务随后没有覆盖或修改它。'],
        ['文件可能在挂载初始化时就从镜像复制进卷；仅有同名文件不能证明本次生成', '即使应用没有输出，这张样张也可能存在。要归到本次导出，仍需能区分批次的生成记录。'],
      ], answer: 3,
    },
  ],
  'docker/logs': [
    {
      id: 'replay-fixed-log-window', kind: 'command',
      stem: '昨天的告警窗口为 5 月 6 日 16:10 至 16:12（UTC+08:00）。两班人要在不同时刻重读同一窗口，打印 Docker 时间戳，不截尾、不跟随。哪条符合？',
      evidence: '模拟工单：日期为 2026-05-06；容器 ledger-api；练习引擎保留了该时段的日志。',
      choices: [
        ['docker logs --timestamps --since 2m ledger-api', '相对时间以每次执行的时刻为基准，两次读取的窗口会移动。'],
        ['docker logs --timestamps --since 2026-05-06T08:10:00Z --until 2026-05-06T08:12:00Z ledger-api', '当地时间减 8 小时得到 UTC。两个绝对时点固定筛选范围，--timestamps 显示每行的 Docker 时间戳。'],
        ['docker logs --timestamps --since 2026-05-06T16:10:00Z --until 2026-05-06T16:12:00Z ledger-api', 'Z 已表示 UTC；把当地钟面时间直接加 Z，会读到晚 8 小时的记录。'],
        ['docker logs --timestamps --since 2026-05-06T08:10:00Z ledger-api', '起点正确，但没有终点，会混入告警结束以后的记录。'],
      ], answer: 1,
    },
    {
      id: 'log-envelope-vs-payload', kind: 'output',
      stem: '按 09:00 至 09:01 UTC 筛日志，为什么结果里会出现 event_at 早于 09:00 的这一行？',
      evidence: '模拟输出：docker logs --timestamps --since 2026-05-06T09:00:00Z --until 2026-05-06T09:01:00Z ledger-api\n2026-05-06T09:00:04.000000000Z job=p24 event_at=2026-05-06T08:59:58Z stage=queued',
      choices: [
        ['Docker 忽略了 --since，只用了 --until', '行首 09:00:04 落在两个边界之间，不需要假设起点失效。'],
        ['业务事件一定在队列中恰好等待了 6 秒', '两个时刻的差值不是入队到出队的测量；这里只有一条 queued 记录。'],
        ['--timestamps 把应用写入的 event_at 改成了 UTC', '该选项在日志行前显示 Docker 的时间戳，不重写正文中的字段。'],
        ['筛选看 Docker 的记录时间，不解析应用正文中的 event_at', '行首 09:00:04 符合时间窗；应用可以在稍后才输出带有较早业务时刻的记录。'],
      ], answer: 3,
    },
    {
      id: 'tail-censors-error-count', kind: 'case',
      stem: '交接写着“这段时间只有一次拒收”。请核实窗口内所有已保留的拒收日志行，不扩大时段。下一步选哪项？',
      evidence: '模拟终端：LO、HI 是已核准的 UTC 起止时刻，窗口已结束。\ndocker logs --since "$LO" --until "$HI" --tail 3 ledger-api\njob=p24 result=reject\njob=p25 result=ok\njob=p26 result=ok',
      choices: [
        ['用 docker logs --since "$LO" --until "$HI" ledger-api 重读，再按 result=reject 计行', '尾样只保证至少看到一行拒收。去掉行数上限、保留原来的两个时间边界，才能核对整个窗口可读取的记录。'],
        ['沿用 --tail 3，另加 --timestamps 再计行', '时间戳便于对时，却不会补回被行数上限截去的较早记录。'],
        ['只保留 --until "$HI"，这样就能把窗口内的拒收全部算准', '去掉下界会把窗口开始前的拒收也算进来，不符合工单范围。'],
        ['把 --tail 改成 4；若第 4 行也是 ok，就可以确认只有一次拒收', '新增的一行不是整段历史；更早的可读记录里仍可能有拒收。'],
      ], answer: 0,
    },
  ],
  'kubernetes/container-logs': [
    {
      id: 'prefix-each-container-tail', kind: 'command',
      stem: 'orders/cart-7 只有 api 和 metrics 两个容器。要一次读取它们当前实例各自末尾至多两行，每行标出来源 Pod 和容器，不再等待。哪条命令符合？',
      choices: [
        ['kubectl logs -n orders cart-7 --all-containers=true --tail=2 --timestamps', '每容器的行数限制正确，但时间戳不能标识行来自 api 还是 metrics。'],
        ['kubectl logs -n orders cart-7 -c api --tail=2 --prefix', '会标来源，但只选择了 api，不会返回 metrics 的两行。'],
        ['kubectl logs -n orders cart-7 --all-containers=true --tail=2 --prefix', '--all-containers 选两个容器；--tail 对每个容器生效，总计最多四行。--prefix 给行加来源，不需要跟随。'],
        ['kubectl logs -n orders cart-7 --all-containers=true --tail=2 --prefix --previous', '多了 --previous，查的是各容器的前一实例，而不是两条当前日志流。'],
      ], answer: 2,
    },
    {
      id: 'moving-previous-instance', kind: 'output',
      stem: '同一 Pod UID、同一 api 容器名，两次交接之间又重启了一次。到 09:06 再查 --previous，还能直接拿到 09:00 那轮结束前的日志吗？',
      evidence: '模拟状态（R1、R2、R3 代表不同容器实例）\n09:02  当前 R2；lastState.terminated：R1，finishedAt=09:00\n09:06  当前 R3；lastState.terminated：R2，finishedAt=09:05\n两次交接均确认最近终止的实例日志可读。',
      choices: [
        ['不能，此时 --previous 指向 R2；查 R1 应找 09:00 对应的既有归档', 'previous 相对当前实例解释。Pod UID 虽然不变，最近一次终止却已经从 R1 变为 R2。'],
        ['能，只要在 --previous 后加 --since-time 设为 09:00 以前', '时间参数筛选已选实例的记录，不会切换到更早的容器实例。'],
        ['能，--previous 会拼接同一 Pod 中 api 的所有已终止实例', '它不是跨历次重启的日志归档，一次请求只选最近的前一实例。'],
        ['不能，因为 R2 才是 09:06 的当前实例', 'R2 确实有日志可查，但 09:06 的当前实例是 R3，R2 已成为前一实例。'],
      ], answer: 0,
    },
    {
      id: 'previous-error-pod-identity', kind: 'case',
      stem: '早班确认 api 重启过，晚班却读不到前一实例。先排除“同名 Pod 已经换了一个”这一种解释；哪条只读查询能与早班记录直接比对？',
      evidence: '模拟交班：两班 context 和 namespace 相同。早班 Pod orders/cart-7 的 UID 记为 P-A。\n晚班：kubectl logs -n orders cart-7 -c api --previous → previous terminated container "api" in pod "cart-7" not found',
      choices: [
        ['kubectl get pod cart-7 -n orders -o name', '名称即使相同也可对应新创建的 Pod；早班留的是 UID。'],
        ['kubectl logs -n orders cart-7 -c api --tail=1', '当前实例的一行应用日志通常没有 Pod 身份信息，也不能代替元数据对比。'],
        ["kubectl get pod cart-7 -n orders -o jsonpath='{.spec.nodeName}'", '同一节点可以先后承载两个同名 Pod，节点名不能识别对象是否重建。'],
        ["kubectl get pod cart-7 -n orders -o jsonpath='{.metadata.uid}'", '比对现在的 UID 与 P-A；不同即为另一对象。若相同，只排除了同名重建，不能据报错抹去早班的重启记录。'],
      ], answer: 3,
    },
  ],
  'kubernetes/rollout': [
    {
      id: 'generation-before-green', kind: 'case',
      stem: '发布单要验收刚改的模板。交班员见副本计数全是 4 就勾了“新模板发布完成”。同一次读取中的哪一对字段要求暂缓这个结论？',
      evidence: '模拟 Deployment orders/cart（当前模板刚变更）\nmetadata.generation: 42       spec.replicas: 4\nstatus.observedGeneration: 41\nstatus.updatedReplicas: 4     status.availableReplicas: 4',
      choices: [
        ['spec.replicas 与 updatedReplicas 都为 4，因此不必再等控制器', '计数相等只有在状态已经反映这次期望变更时，才能作为本次验收的证据。'],
        ['generation 为 42，而 observedGeneration 仍为 41', '控制器报告的状态尚未确认观察到第 42 代。先回读到这一代的状态，再核对更新、可用和旧副本情况。'],
        ['generation 比副本数大，所以还差 38 个副本', 'generation 是对象期望状态的代数，不是期望容量，不能与副本数相减。'],
        ['observedGeneration 为 41，因此要改查 rollout 修订 41', '对象代数与 Deployment 模板修订号不是同一编号，不能这样选择修订。'],
      ], answer: 1,
    },
    {
      id: 'available-new-replica-bounds', kind: 'output',
      stem: '新旧副本正在交接。没有逐个 ReplicaSet 的可用数，只凭这份总表，能把“已可用的新模板副本数”限定到什么范围？',
      evidence: '模拟 Deployment 同一时刻，控制器已观察当前代数，没有终止中的副本。\n期望=4；status.replicas=5（新旧合计）；updatedReplicas=3；availableReplicas=4。',
      choices: [
        ['恰好 3 个', '3 是新模板副本总数；若 2 个旧副本都可用，则只需 2 个新副本可用就能凑到 4。'],
        ['恰好 1 个', '若只有 1 个新副本可用，即使 2 个旧副本都可用，合计也只有 3 个。'],
        ['至少 2 个、至多 3 个', '5 个里只有 2 个旧副本，4 个可用副本中至少 2 个是新的；上界则是全部 3 个新副本。'],
        ['恰好 4 个', '4 是新旧合计的可用数，比新模板副本总数 3 还大，不可能全是新的。'],
      ], answer: 2,
    },
    {
      id: 'failedcreate-before-pod-logs', kind: 'command',
      stem: '发布没有进展。已按 UID 核实新模板对应哪个 ReplicaSet，要查看它创建 Pod 时 API 返回的具体错误；下一条只读查询选哪条？',
      evidence: '模拟交接：orders/cart 的 ReplicaFailure=True，reason=FailedCreate。\n旧 ReplicaSet cart-old 有 3 个 Pod；新 ReplicaSet cart-next 期望 1、实际 0，尚无子 Pod。新 ReplicaSet 的近期事件仍保留。',
      choices: [
        ['kubectl describe replicaset cart-next -n orders', '直接查看创建者的条件与近期事件；例如是否被配额拒绝，要以实际错误消息为准，而不是先猜应用故障。'],
        ['kubectl logs -n orders deployment/cart --tail=10', '新 ReplicaSet 还没有 Pod，这样即使读到日志，也来自已有 Pod 的进程，不是创建请求的错误。'],
        ['kubectl rollout history deployment/cart -n orders', '历史可用于核对保留的模板修订，不会列出新 ReplicaSet 创建 Pod 时的事件。'],
        ['kubectl describe replicaset cart-old -n orders', '作用域与资源类型都对，但对象是旧 ReplicaSet；工单要查新副本的创建者。'],
      ], answer: 0,
    },
  ],
  'components/etcd': [
    {
      id: 'hash-at-common-revision', kind: 'command',
      stem: '两份 hashkv 结果里的哈希不同。小型模拟库已允许运维员只读比对 A、B，二者仍保留修订 802，压缩基线相同。哪条查询能先排除“比较的版本不同”？',
      evidence: '模拟摘录（A、B 属于同一集群；PAIR 是题中两端点的列表）\n端点   HASH      HASH REVISION\nA      319002    802\nB      775106    805',
      choices: [
        ['etcdctl --endpoints="$PAIR" endpoint status -w table', '能列 Raft 角色和进度，但不能算出两个端点在同一键空间修订上的哈希。'],
        ['etcdctl --endpoints="$PAIR" endpoint hashkv -w table', '未钉住修订，取各端点当前的哈希；若仍有进展，仍可能比较到不同版本。'],
        ['etcdctl --endpoints="$PAIR" endpoint health', '检查端点能否处理健康请求，不比较指定修订的键空间。'],
        ['etcdctl --endpoints="$PAIR" endpoint hashkv --rev=802 -w table', '向同一对端点指定共同保留的修订；核对返回的 HASH REVISION 再比较哈希。原表本身不能证明副本不一致。'],
      ], answer: 3,
    },
    {
      id: 'raft-apply-gap-window', kind: 'output',
      stem: '同一 etcd 成员、任期不变。有人把两列之差记成“延迟秒数”。这两次 endpoint status 实际显示了什么？',
      evidence: '模拟字段摘录\n时刻       RAFT INDEX   RAFT APPLIED INDEX\n10:20:00        9100                 9093\n10:20:10        9112                 9108',
      choices: [
        ['应用延迟由 7 秒降到 4 秒', '相减得到的是日志索引距离，不是耗时；表里没有每项从提交到应用的时间。'],
        ['两个采样点的索引差从 7 缩到 4，但末次仍未齐平', '前列前进 12、已应用索引前进 15，所以差距缩小了 3；两个点不能证明中途一直在缩小。'],
        ['10 秒里恰好修改了 15 个不同的业务键', '已应用索引的增量不是不同键的数量，日志条目与业务键并非一一对应。'],
        ['末次只差 4，故再过 4 秒一定追平', '后续还可能产生新日志，应用速度也可能改变；末次差值不提供追平时刻。'],
      ], answer: 1,
    },
    {
      id: 'key-incarnation-gap', kind: 'case',
      stem: '交班员看到前后两次都存在同名键，就把它们画成一条连续的更新曲线。下列哪一处应断开？',
      evidence: '模拟记录：同集群、同一键路径，两次一致性读取只留元数据。\n在库修订 450：create_revision=420，mod_revision=448，version=5\n在库修订 459：create_revision=457，mod_revision=457，version=1',
      choices: [
        ['不能断开；只要路径不变，version 就应跨两次创建连续计数', 'version 只在本次创建的生命周期内计数；路径可被再次使用。'],
        ['旧键最后一次修改是 448，所以它一定在 448 被删除', '在更晚的修订 450 仍读到了旧键；mod_revision 448 描述那次读取之前的最后修改。'],
        ['450 时是旧键，457 创建了同名新键；缺少旧键被删除时的确切修订', 'create_revision 改变且 version 从 1 起算，说明是两次创建。现有两份读取不是两者之间的完整事件历史。'],
        ['库修订从 450 到 459，说明该键经历了 9 次更新', '库修订还会因其他键的变化推进；不能把其差值当作该键的修改次数。'],
      ], answer: 2,
    },
  ],
  'components/scheduler': [
    {
      id: 'pod-fit-not-pooled', kind: 'output',
      stem: '两个节点合计的 CPU 和内存都够。这一次过滤，哪个节点能放下整个 Pod？',
      evidence: '模拟调度快照：只有两个普通容器，请求分别为 350m / 300Mi 和 250m / 150Mi。无初始化容器、Pod 级资源或额外开销，无其他约束。\n节点尚可承接的请求：A = 900m / 200Mi；B = 400m / 900Mi。',
      choices: [
        ['A，因为 900m 超过两个容器合计的 CPU 请求', 'CPU 满足，但 A 的 200Mi 小于整个 Pod 的 450Mi 内存请求。'],
        ['B，因为 900Mi 足够，且每个容器单独都不超过 400m', '两个普通容器的请求要计在同一节点上；B 的 400m 低于合计 600m。'],
        ['选 A 的 CPU 和 B 的内存，各自预留所需的一份', '被绑定到节点的是整个 Pod，不能用另一节点的空余内存弥补本节点的缺口。'],
        ['两台都不行；没有一台同时满足 600m 和 450Mi', '先按资源分别加总同一 Pod 的容器请求，再逐节点比较。集群合计余量不能证明有可行节点。'],
      ], answer: 3,
    },
    {
      id: 'required-affinity-terms', kind: 'case',
      stem: '三个练习节点都放得下这个 Pod，没有其他约束。仅按以下 required 节点亲和性过滤，哪几个能进入打分？',
      evidence: '模拟规格：requiredDuringSchedulingIgnoredDuringExecution.nodeSelectorTerms 有两项，操作符均为 In。\n项 1：disk ∈ {ssd}，且 zone ∈ {east}\n项 2：pool ∈ {archive}\n节点 A：disk=ssd, zone=west, pool=web\n节点 B：disk=hdd, zone=west, pool=archive\n节点 C：disk=ssd, zone=east, pool=web',
      choices: [
        ['只有 A、C，disk=ssd 即满足项 1', '同一项内的表达式必须全部满足；A 缺少 east，而且也不满足项 2。'],
        ['B 和 C；B 满足项 2，C 满足项 1', 'nodeSelectorTerms 各项之间是“或”，项内表达式是“且”。通过硬过滤还不能确定最后绑定哪台。'],
        ['都不行，因为没有节点同时满足项 1 和项 2', '若要求同时满足就会排除 B、C，但这里两组是备选项，不是需要叠加的条件。'],
        ['只有 C，项 2 只是项 1 通过后的打分偏好', '两项都在 required 内；项 2 可以独立使 B 成为候选，不是 preferred 评分规则。'],
      ], answer: 1,
    },
    {
      id: 'affinity-binding-timeline', kind: 'case',
      stem: '巡检发现一个运行中的 Pod 不符合节点现在的标签。仅按这条亲和性规则，哪种解释能同时说明绑定记录和当前快照？',
      evidence: '模拟时间线：Pod 的规则从创建起一直是 requiredDuringSchedulingIgnoredDuringExecution：要求 pool=render。\n11:00 节点 A 标签 pool=render，调度器将 Pod 绑定到 A。\n11:10 A 的标签变为 pool=batch。11:12 同一 UID 的 Pod 仍在 A 上运行。',
      choices: [
        ['绑定时满足硬约束；此规则本身不因运行期间标签改变而驱逐或重新绑定该 Pod', 'required 约束的是调度时刻；IgnoredDuringExecution 区分了绑定以后的行为。后来的标签快照不能反证当初选错。'],
        ['11:12 的标签证明 11:00 时一定是一次违规绑定', '这是两个时点的标签；11:00 的记录明确满足 pool=render。'],
        ['只要旧 Pod 还在 A，新的同规格 Pod 此刻也一定能选 A', '新的调度会按当时的标签重新过滤；旧绑定不是对新 Pod 的豁免。'],
        ['规则属于 preferred，所以调度和运行时都可以忽略 pool 标签', '它确实是 required，在最初选节点时不能忽略；运行期不驱逐不是把硬约束改成偏好。'],
      ], answer: 0,
    },
    {
      id: 'verify-scheduling-attempt', kind: 'command',
      stem: '09:10 的调度事件曾报告无可行节点。09:14 收到同名 Pod 的新工单，先核对是否还是当时那个对象、现在是否已有节点绑定。哪一条恰好读出这两项？',
      evidence: '模拟事件归档：orders/draft-4，涉及的 Pod UID 记为 P-D，原因 FailedScheduling。工单只准读该 Pod，不列节点。',
      choices: [
        ['kubectl get pod draft-4 -n orders -o custom-columns=NAME:.metadata.name,NODE:.spec.nodeName', '能读到当前节点名，但 Pod 名可能复用；没有 UID，无法和旧事件认准同一个对象。'],
        ['kubectl get pod draft-4 -n orders -o custom-columns=UID:.metadata.uid,SCHEDULER:.spec.schedulerName', 'schedulerName 表示负责调度的调度器名，即使尚未选好节点也可以有值。'],
        ['kubectl get pod draft-4 -n orders -o custom-columns=UID:.metadata.uid,NODE:.spec.nodeName', '比对 UID 后再看 nodeName；如果仍是 P-D 且已有节点名，就不能把 09:10 的失败写成它此刻仍待分配。'],
        ['kubectl get pod draft-4 -n orders -o custom-columns=UID:.metadata.uid,PHASE:.status.phase', 'phase 不是绑定结果；Pending 可见于绑定前，也可见于绑定后容器尚未启动时。'],
      ], answer: 2,
    },
  ],
};
