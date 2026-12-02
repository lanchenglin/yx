import type { Course } from '../types.js';

export default {
  id: 'kubernetes',
  title: 'Kubernetes：用 kubectl 交接应用现场',
  intro: '你负责本地练习集群 local-lab 的 orders 命名空间，预期的 context 名是 training。只读授权限于该空间的练习 Pod、事件、脱敏容器日志、Deployment、ReplicaSet、Service、EndpointSlice 和 PVC；可读本地 context 名及其默认命名空间。第一关先确认 context，后续均已确认是 training。各关为独立的模拟现场，不运行命令，不需要节点或控制面权限。',
  lessons: [
    {
      id: 'scope',
      title: '先确认这次查询会落在哪里',
      goal: '区分当前 context 的名称、它所引用的集群和默认命名空间，用一次性参数限定查询目标。',
      notes: [
        'context 是本地 kubeconfig 中一组访问设置（集群、用户、默认命名空间）的名字，不等于集群名，也不代表得到了授权。',
        '--context 和 --namespace 只限定本次调用；查询同名对象时，先确认两者，不必切换或改写默认配置。',
      ],
      sources: [
        { label: 'Kubernetes：kubeconfig 与 context', url: 'https://kubernetes.io/docs/concepts/configuration/organize-cluster-access-kubeconfig/' },
        { label: 'kubectl config current-context：读取当前名称', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_current-context/' },
        { label: 'kubectl config get-contexts：查看指定配置项', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_get-contexts/' },
        { label: 'kubectl get：对象名与作用域参数', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/' },
      ],
      questions: [
        {
          id: 'current-name', kind: 'command',
          stem: '接手终端后的第一步是核对本地设置。只要输出当前选中的 context 名称，不发集群请求。哪条命令直接给出它？',
          choices: [
            ['kubectl config get-contexts training -o name', '这是按指定名称查本地条目；即使它未被选中也能返回 training。'],
            ['kubectl version --client', '显示本地客户端版本，不说明选中了哪套访问设置。'],
            ['kubectl config current-context', '读取 kubeconfig 的当前 context 名；若不是预期值，应先停止对象查询。'],
            ['kubectl help get', '只显示 get 命令帮助，不读取当前选择。'],
          ], answer: 2,
        },
        {
          id: 'context-row', kind: 'output',
          stem: '核对 training 的这一行，哪条记录与字段一致？',
          evidence: '模拟输出：kubectl config get-contexts training\nCURRENT   NAME       CLUSTER      AUTHINFO       NAMESPACE\n*         training   local-lab    orders-reader  sandbox',
          choices: [
            ['当前 context 是 training，引用集群 local-lab；查询受权的 orders 时要显式指定 -n orders', '星号标记选中行，默认命名空间是 sandbox，不是工单目标。读本地设置不等于得到额外访问权。'],
            ['当前命名空间是 orders-reader', 'orders-reader 位于 AUTHINFO 列，是身份配置的名字，不是命名空间。'],
            ['访问该集群应把 local-lab 作为这行的 context 名', 'local-lab 位于 CLUSTER 列；这行的 context 名在 NAME 列。'],
            ['sandbox 出现在此处，说明获准查看其中的全部 Pod', '默认命名空间只影响请求目标，不能证明服务端授予了权限。'],
          ], answer: 0,
        },
        {
          id: 'one-object', kind: 'case',
          stem: '工单要求命令自身明确写出 training 和 orders，且只返回名为 cart 的 Service，不列其他对象。选哪条？',
          choices: [
            ['kubectl --context training -n orders get deployment cart', '作用域正确，但读的是 Deployment，不是 Service。'],
            ['kubectl --context training -n orders get services', '在正确作用域列出服务，但未限定到名字 cart。'],
            ['kubectl -n orders get service cart', '会沿用当前 context；虽已核实，但不满足命令自身也要明确写出的交接要求。'],
            ['kubectl --context training -n orders get service cart', '本次请求明确了 context、命名空间、资源类型和名称，不改默认配置。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'pod-events',
      title: '解释 Pod 在运行却未就绪的原因',
      goal: '串起 Pod 状态、就绪条件与近期事件，分清就绪探针失败和容器重启。',
      notes: [
        'get pod 的 STATUS 和 READY 回答不同问题。进程可以运行着，却因就绪检查不通过而不能接收正常服务流量。',
        'describe 给出对象状态、条件与相关事件；events 可以限定到单个对象、事件类型。事件是某个时刻的观察，不是永久历史。',
      ],
      sources: [
        { label: 'kubectl events：限定对象和事件类型', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_events/' },
        { label: 'Kubernetes：Pod 生命周期与条件', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/' },
        { label: 'Kubernetes：就绪、存活和启动探针', url: 'https://kubernetes.io/docs/concepts/workloads/pods/probes/' },
        { label: 'Kubernetes：用 describe 排查运行中的 Pod', url: 'https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/' },
      ],
      questions: [
        {
          id: 'pod-warnings', kind: 'command',
          stem: '只取 orders 中 cart-7 这个 Pod 的近期 Warning 事件，不混入 Normal 事件或别的对象。选哪条？',
          choices: [
            ['kubectl events -n orders --for pod/cart-7', '限定了对象，没有限定类型，Normal 也可能出现。'],
            ['kubectl events -n orders --for pod/cart-7 --types=Warning', '--for 选中对象，--types 再限定 Warning，两项范围都满足。'],
            ['kubectl events -n orders --types=Warning', '限制事件类型但没指定对象，可能包含同一命名空间的其他告警。'],
            ['kubectl logs -n orders cart-7 -c api --tail=5', '读的是容器进程输出，不是 Pod 的事件记录。'],
          ], answer: 1,
        },
        {
          id: 'ready-not-running', kind: 'output',
          stem: '本关 cart-7 只有一个容器。哪句话最适合记入交接？',
          evidence: '模拟输出：kubectl get pod cart-7 -n orders\nNAME     READY   STATUS    RESTARTS   AGE\ncart-7   0/1     Running   0          2m\n模拟摘录：cart-7 最近一条 Warning / Unhealthy\nReadiness probe failed: HTTP probe failed with statuscode: 503',
          choices: [
            ['Running 表示应用的就绪探针已通过', 'Running 并不承诺就绪；READY 的分子是 0，且事件记录了一次就绪探针失败。'],
            ['收到 HTTP 503 说明调度器还没有分配节点', '该事件来自就绪探针，不是 FailedScheduling；Pod 已显示 Running。'],
            ['进程已在运行，但采样时未就绪；近期就绪探针返回过 503', '状态列、READY 和事件分别支持这三点，无需推断是哪里产生了 503。'],
            ['就绪检查失败已经让该容器重启一次', '就绪探针本身不触发重启，而且本次 RESTARTS 为 0。'],
          ], answer: 2,
        },
        {
          id: 'old-warning', kind: 'case',
          stem: '十分钟后，同一 UID 的 cart-7 显示 READY 1/1、Ready=True。事件列表仍有十分钟前的 Warning，但没有更新的告警。如何解释？',
          choices: [
            ['当前快照已就绪；旧 Warning 记录早先的一次失败，两者可以同时成立', '条件描述采样时的状态，事件有自己的发生时间；要判断是否复发需看后续变化。'],
            ['只要 Warning 还列着，当前就一定不能接收流量', '历史事件仍可见不等于当前 Ready 条件为假。'],
            ['READY 恢复证明旧 Warning 属于另一个 Pod', '题中 UID 相同，同一个 Pod 的就绪状态也会变化。'],
            ['没有新 Warning 可以证明接下来不会再失败', '这只描述已看到的事件，不能预测将来。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'container-logs',
      title: '找到重启前那一个容器的日志',
      goal: '明确日志所属的 Pod、容器和实例，区分当前实例、前一实例以及同 Pod 的其他容器。',
      notes: [
        '本关 cart-7 有 api 和 metrics 两个容器。kubectl logs 的 -c 是容器名；同一个 Pod 中的两个容器不共享一条日志流。',
        '--previous 取该 Pod 中所选容器的前一已终止实例（若仍可用），不是任意历史版本，也不是上一个同名 Pod 的日志。',
      ],
      sources: [
        { label: 'kubectl logs：容器、前一实例和尾部行数', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/' },
        { label: 'Kubernetes：Pod 身份与容器重启', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/' },
      ],
      questions: [
        {
          id: 'current-api', kind: 'command',
          stem: '要读 cart-7 中当前 api 实例的最后至多 15 行，不读 metrics，也不持续等待。选哪条？',
          choices: [
            ['kubectl logs -n orders cart-7 -c metrics --tail=15', '行数正确，但选择的是 metrics 容器。'],
            ['kubectl logs -n orders cart-7 -c api --previous --tail=15', '选择了 api，但 --previous 要找前一实例。'],
            ['kubectl logs -n orders cart-7 -c api --tail=15 -f', '先取最近行后会继续跟随，不满足一次性读取。'],
            ['kubectl logs -n orders cart-7 -c api --tail=15', '-c 指向 api，不加 --previous 表示当前实例；--tail 控制初始行数且未开启跟随。'],
          ], answer: 3,
        },
        {
          id: 'restart-owner', kind: 'output',
          stem: '根据容器级状态，哪条时间线成立？',
          evidence: '模拟摘录：cart-7 的 status.containerStatuses\nname      restartCount   state     lastState.terminated.exitCode\napi       2              running   1\nmetrics   0              running   —',
          choices: [
            ['api 现在已退出，当前退出码是 1', '1 属于 lastState；api 的当前状态列是 running。'],
            ['api 记录了两次重启，最近一次终止的退出码为 1；metrics 未记录重启', '各行对应各自的容器，lastState 描述上个状态，并非所有历史退出记录。'],
            ['因为同属 cart-7，metrics 也一定重启了两次', '重启数按容器记录，metrics 行显示 0。'],
            ['两次重启都由同一个应用错误引起', '只有最近一次的退出码，没有两次的根因记录。'],
          ], answer: 1,
        },
        {
          id: 'prior-api', kind: 'case',
          stem: '当前 api 的日志只有启动成功。工单关心同一 Pod 中 api 最近一次退出前的末尾 30 行，已确认前一实例日志可用。下一步读什么？',
          choices: [
            ['kubectl logs -n orders cart-7 -c api --previous --tail=30', '保留 Pod 和容器选择，再用 --previous 指到上一个已终止实例；可与 --tail 组合。'],
            ['kubectl logs -n orders cart-7 -c api --since=30m', '时间过滤仍作用于当前实例，不会切到前一实例。'],
            ['kubectl logs -n orders cart-7 -c metrics --previous --tail=30', '选择的是 metrics 的前一实例，而不是已退出的 api。'],
            ['kubectl events -n orders --for pod/cart-7', '事件有助于对照重启时间，但不是进程终止前写出的应用日志。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'rollout',
      title: '跟进一次应用滚动更新',
      goal: '以应用维护者的视角读取 Deployment 滚动状态、核对 ReplicaSet 归属，并区分已更新和已就绪的副本。',
      notes: [
        'Deployment 的 Pod 模板发生变化时会通过 ReplicaSet 交接副本。滚动期间新旧 ReplicaSet 可以同时存在；对象名相似不能代替所有者引用。',
        'UP-TO-DATE 表示使用当前期望模板的副本数，不等于可用数；rollout status 是观察命令，默认等待，--watch=false 只报告当下进度。',
      ],
      sources: [
        { label: 'Kubernetes：读取 Deployment 与滚动进度', url: 'https://kubernetes.io/docs/concepts/workloads/controllers/deployment/' },
        { label: 'Kubernetes：ReplicaSet 与 Pod 的所有者引用', url: 'https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/' },
        { label: 'kubectl rollout status：状态与 watch 选项', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/' },
      ],
      questions: [
        {
          id: 'status-once', kind: 'command',
          stem: '发布人只要 orders/cart 这个 Deployment 的当前滚动进度消息，不等到发布结束，也不改配置。选哪条？',
          choices: [
            ['kubectl rollout status -n orders deployment/cart', '能报告滚动进度，但默认会继续观察，发布未结束时通常不会立即返回。'],
            ['kubectl get -n orders replicaset cart-r2', '只读这个 ReplicaSet 的摘要，不是 Deployment 的滚动状态消息。'],
            ['kubectl rollout status -n orders deployment/cart --watch=false', '直接询问该 Deployment 的 rollout 状态，并关闭后续等待。'],
            ['kubectl describe -n orders service cart', '读同名 Service 的详情，服务不是这次滚动进度的来源。'],
          ], answer: 2,
        },
        {
          id: 'updated-not-ready', kind: 'output',
          stem: 'cart 期望 3 个副本。仅根据这行摘要，哪条发布记录可信？',
          evidence: '模拟输出：kubectl get deployment cart -n orders\nNAME   READY   UP-TO-DATE   AVAILABLE   AGE\ncart   2/3     3            2           2d',
          choices: [
            ['3 个副本都已更新且全部可用', 'UP-TO-DATE 的 3 不是 AVAILABLE；可用数目前是 2。'],
            ['这个 Deployment 期望副本数是 2', 'READY 的分母 3 才是期望数，分子 2 是就绪数。'],
            ['尚未就绪的那个副本必定卡在拉取镜像', '摘要没有给原因，需要关联具体 Pod 状态与事件。'],
            ['更新到当前模板的有 3 个，但目前可用的只有 2 个', '分别读 UP-TO-DATE 和 AVAILABLE 两列；尚不能据此交接为全部可用。'],
          ], answer: 3,
        },
        {
          id: 'owner-chain', kind: 'case',
          stem: '同空间的几个工作负载都有 app=cart 标签。怎样根据摘录确认 cart-p8 归哪个 Deployment 管，而不把标签相同当作所有权？',
          evidence: '模拟摘录：仅列 controller=true 的 ownerReferences，括号中为 UID\nPod cart-p8 → ReplicaSet cart-r2 (rs-02)\nReplicaSet cart-r2 (rs-02) → Deployment cart (dep-01)\nReplicaSet cart-batch-r1 (rs-09) → Deployment cart-batch (dep-09)',
          choices: [
            ['只要名字以 cart 开头，就都归 Deployment cart 管', '命名前缀不是控制关系，cart-batch-r1 的引用明确指向另一对象。'],
            ['按控制者引用和 UID，从 cart-p8 追到 cart-r2，再到 Deployment cart', 'Pod 的直接控制者是匹配 UID 的 ReplicaSet，沿下一层引用才得到 Deployment。'],
            ['cart-p8 的直接控制者是 Deployment cart，没有中间对象', '它的控制者引用写的是 ReplicaSet；Deployment 是再上一层。'],
            ['只凭 app=cart 即可在这两个 Deployment 中唯一定位所有者', '题中该标签被多个工作负载共用，不能替代 ownerReferences。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'service-backends',
      title: '把 Service 的端口和后端对上',
      goal: '按 Service 名找到关联的 EndpointSlice，辨别服务端口、后端端口及当前就绪的端点。',
      notes: [
        '本关 cart 是带 selector 的普通 ClusterIP Service，publishNotReadyAddresses=false，且没有终止中的端点。port 是服务端口，targetPort 是后端端口。',
        '一个 Service 可以对应多片 EndpointSlice。按 kubernetes.io/service-name 标签收集全部分片，再读它们的端口、端点地址和就绪条件；不需要连接这些地址。',
      ],
      sources: [
        { label: 'Kubernetes：Service 选择器与端口', url: 'https://kubernetes.io/docs/concepts/services-networking/service/' },
        { label: 'Kubernetes：EndpointSlice 关联标签和端点条件', url: 'https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/' },
        { label: 'kubectl get：使用标签选择器', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/' },
      ],
      questions: [
        {
          id: 'find-slices', kind: 'command',
          stem: '要列出 orders 中与 Service cart 关联的所有 EndpointSlice，但不混入别的服务。哪条命令按标准关联标签过滤？',
          choices: [
            ['kubectl get endpointslices -n orders -l kubernetes.io/service-name=cart', '关联标签的值是 Service 名；返回该服务的各个匹配分片，不假定只有一片。'],
            ['kubectl get endpointslice cart -n orders', '这是按分片自身的对象名查找，分片名不等于关联服务名。'],
            ['kubectl get pods -n orders -l app=cart', '这是 Pod 候选清单，不是 Service 的 EndpointSlice 对象。'],
            ['kubectl get service cart -n orders', '读 Service 本身，不返回它的全部后端分片。'],
          ], answer: 0,
        },
        {
          id: 'endpoint-port', kind: 'output',
          stem: '下面是该时刻的全部分片。只按对象状态记一条“服务端口 → 标记就绪的后端”，哪条正确？',
          evidence: '模拟字段摘录：Service cart\nspec.ports: [{name: http, port: 80, targetPort: 8080, protocol: TCP}]\n模拟字段摘录：EndpointSlice cart-f6x\nports: [{name: http, port: 8080, protocol: TCP}]\nendpoints: [{addresses: [10.40.0.8], conditions: {ready: true}}, {addresses: [10.40.0.9], conditions: {ready: false}}]',
          choices: [
            ['8080/TCP → 10.40.0.8:80', '把服务的 port 和后端使用的端口倒过来了。'],
            ['80/TCP → 10.40.0.9:8080', '端口方向正确，但这个端点标记为 ready: false。'],
            ['80/TCP → 10.40.0.8:8080', 'Service 的 port 是 80，分片端口是 8080，而 .8 的 ready 为 true；这不是一次实际请求。'],
            ['80/TCP → 10.40.0.8:80', '后端地址选对了，但分片公布的端口是 8080，不是 Service 的 80。'],
          ], answer: 2,
        },
        {
          id: 'selector-mismatch', kind: 'case',
          stem: 'Service cart 有 ClusterIP，应用 Pod 都已就绪，却没有匹配端点。此快照中哪条观察能解释这一现象？',
          evidence: '模拟摘录（orders，无其他应用 Pod）\nService cart 的 spec.selector：app=cart, track=stable\n两个应用 Pod 的 labels 均为：app=cart, track=canary\n关联 EndpointSlice 的端点总数：0',
          choices: [
            ['同有 app=cart 已经足够，track 不参与匹配', '同一选择器的这两项都要满足，不能只取第一项。'],
            ['Service 要求 track=stable，这两个 Pod 均不满足，因此它们不会作为匹配后端', 'Ready 并不绕过标签选择器；差异在 track，不需要推测控制面异常。'],
            ['有 ClusterIP 就表示一定至少有一个可用后端', '服务地址与后端清单是不同信息，地址存在不保证能选中 Pod。'],
            ['端点总数为 0 证明应用 Pod 都未启动', 'Pod 在题中已就绪；无端点可以是选择器没有匹配，并非进程没有运行。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'storage-claims',
      title: '沿 Pod 挂载找到对应的存储声明',
      goal: '从容器内路径追到 Pod 的卷名和同命名空间 PVC，区别声明绑定与容器实际挂载。',
      notes: [
        '容器的 volumeMounts.name 先对应本 Pod 的 volumes.name；若卷类型是 persistentVolumeClaim，再沿 claimName 找同一命名空间里的 PVC。',
        'PVC 的 Bound 表示已与 PV 绑定，不是应用成功读写的证明。Pod 的挂载事件能补充绑定之后的证据。',
      ],
      sources: [
        { label: 'Kubernetes：Pod 卷与容器挂载点', url: 'https://kubernetes.io/docs/concepts/storage/volumes/' },
        { label: 'Kubernetes：PVC 的绑定与使用', url: 'https://kubernetes.io/docs/concepts/storage/persistent-volumes/' },
        { label: 'kubectl describe：查看对象详情和相关事件', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_describe/' },
      ],
      questions: [
        {
          id: 'claim-status', kind: 'command',
          stem: '工单已给出 orders 中 PVC 的准确名字 receipt-store。只看这个声明摘要的 STATUS、VOLUME 等列，不需要集群级资源。选哪条？',
          choices: [
            ['kubectl get pod receipt-2 -n orders', '返回 Pod 摘要，不是声明的绑定状态。'],
            ['kubectl get pvc -n orders', '包含这项声明，但还会列出空间内其他声明，不符合只看一个对象的要求。'],
            ['kubectl events -n orders --for pod/receipt-2', '能取该 Pod 的事件，但不产生这项 PVC 的摘要列。'],
            ['kubectl get pvc receipt-store -n orders', '显式限定命名空间和声明名，直接查看该 PVC 的状态及绑定卷名。'],
          ], answer: 3,
        },
        {
          id: 'path-to-claim', kind: 'output',
          stem: '容器 writer 的 /receipts 对应哪一个声明？',
          evidence: '模拟摘录：Pod receipt-2（namespace: orders）\nwriter.volumeMounts: [{name: spool, mountPath: /receipts}]\nspec.volumes: [{name: spool, persistentVolumeClaim: {claimName: receipt-store}}, {name: scratch, emptyDir: {}}]',
          choices: [
            ['orders 中名为 spool 的 PVC', 'spool 是 Pod 内部把挂载和卷对应起来的名字，不是该卷的 claimName。'],
            ['orders 中名为 receipt-store 的 PVC', '沿 /receipts → spool → claimName 得到 receipt-store，声明与使用它的 Pod 在同一命名空间。'],
            ['名为 scratch 的 PVC', 'scratch 对应 emptyDir，且不是 writer 在 /receipts 挂载的卷。'],
            ['名为 /receipts 的 PVC', '/receipts 是容器内路径，不能据此当作声明名。'],
          ], answer: 1,
        },
        {
          id: 'bound-not-mounted', kind: 'case',
          stem: '工单把 Bound 写成“应用已经能写盘”。根据这份证据应怎样修正？',
          evidence: '模拟摘录\nPVC receipt-store：STATUS=Bound，VOLUME=pv-receipts\nPod receipt-2：阶段 Pending；最近事件 Warning / FailedMount，消息提到卷 spool 挂载超时',
          choices: [
            ['声明已绑定，但 Pod 最近一次挂载出现超时；尚不能确认应用已能写入', '声明绑定和节点为 Pod 准备挂载是不同环节。Pod 事件给出挂载问题，不给出应用写入成功的证据。'],
            ['FailedMount 意味着 PVC 当前一定是 Pending', '挂载失败并不撤销已展示的 Bound 状态。'],
            ['一旦声明 Bound，后续看到的挂载 Warning 都可以忽略', 'Bound 只描述 PV/PVC 的关系，不保证挂载环节没有问题。'],
            ['一次挂载超时已证明底层数据丢失', '超时是操作未及时完成的观察，不是对卷内容的检查。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'scheduling',
      title: '把 Pending 与资源请求对起来',
      goal: '结合 Pod 自身的请求量、调度条件与事件说明一次未调度的原因，不把 limits 或实时利用率当成调度余量。',
      notes: [
        '普通单容器 Pod 的 CPU request 是调度时要计入的请求量；limit 是运行时约束。1000m CPU 等于 1 个 CPU，m 不是内存单位。',
        'Pending 并非只有一种原因。先看 PodScheduled 和事件，再区分资源请求放不下、声明未绑定，还是已经调度但容器尚未准备好。',
      ],
      sources: [
        { label: 'Kubernetes：CPU 单位、requests 与 limits', url: 'https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/' },
        { label: 'Kubernetes：在 Pod 详情中读调度事件', url: 'https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/' },
        { label: 'Kubernetes：Pod 的 Pending 阶段', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/' },
        { label: 'Kubernetes：存储声明和绑定', url: 'https://kubernetes.io/docs/concepts/storage/persistent-volumes/' },
      ],
      questions: [
        {
          id: 'pod-details', kind: 'command',
          stem: '工单指明 receipt-batch 这个 Pod 一直 Pending。要在同一次只读查询中看到它的容器 Requests、Pod 条件和近期 Events 的可读摘要，选哪条？',
          choices: [
            ['kubectl get pod receipt-batch -n orders', '默认短表适合确认阶段，不含逐容器请求和事件详情。'],
            ['kubectl events -n orders --for pod/receipt-batch', '给事件，但不展示 Pod 当前配置的 requests 和条件。'],
            ['kubectl describe pod receipt-batch -n orders', '对指定 Pod 生成详情，包含容器资源设置、条件及已关联的近期事件（若有）。'],
            ['kubectl get pvc receipt-store -n orders', '只读存储声明，不给该 Pod 的调度条件或 CPU 请求。'],
          ], answer: 2,
        },
        {
          id: 'cpu-fit', kind: 'output',
          stem: '该 Pod 只有一个普通容器，没有初始化容器、Pod 级资源设置或额外开销。调度器这次报告了什么？',
          evidence: '模拟 Pod 详情（节选）\nRequests: cpu: 750m\nLimits:   cpu: 1500m\nConditions: PodScheduled=False\nWarning  FailedScheduling  default-scheduler  0/2 nodes are available: 2 Insufficient cpu.',
          choices: [
            ['1500m 的 limit 就是本次必须预留的 CPU 请求', '显式 request 是 750m，limit 是运行时约束，不能替代这里的调度请求。'],
            ['两个节点的物理 CPU 此刻都跑满了', '调度器依据可分配量和已计入的请求量判断，不是在报告 CPU 实时利用率。'],
            ['该容器实际正在使用 750m CPU', '750m 是配置的请求量，Pod 还未被调度，不是使用量采样。'],
            ['两台节点按调度记账都放不下这份 750m（0.75 CPU）的请求', 'PodScheduled=False 与 Insufficient cpu 指向本次放置失败；无需查询节点或推测运行时用量。'],
          ], answer: 3,
        },
        {
          id: 'pending-storage', kind: 'case',
          stem: '另一个同空间的 Pod 也 Pending，但证据如下。交接时应优先给哪条排查线索？',
          evidence: '模拟摘录：Pod archive-4\nPodScheduled=False；唯一 PVC 引用 claimName=archive-data\nWarning / FailedScheduling: pod has unbound immediate PersistentVolumeClaims.\n同空间 PVC archive-data：STATUS=Pending',
          choices: [
            ['仍按 CPU 不足交接，因为所有 Pending 都是节点算力不够', '这里没有 Insufficient cpu，而给出了具体的未绑定声明原因。'],
            ['本次调度被未绑定的即时绑定 PVC 阻挡，先核对 orders/archive-data 的状态和事件', 'Pod 事件、唯一引用和 PVC 状态吻合；先沿已授权的声明查证，不必假定存储提供方的根因。'],
            ['归因为应用启动后的内存超限', 'Pod 还未调度，摘录也没有容器终止或 OOM 证据。'],
            ['宣布底层存储已损坏', 'Pending 说明声明尚未完成绑定，不能直接定位为介质损坏。'],
          ], answer: 1,
        },
      ],
    },
  ],
} satisfies Course;
