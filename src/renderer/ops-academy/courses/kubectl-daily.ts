import type { Lesson } from '../types.js';

export const kubectlDailyLessons: Lesson[] = [
  {
    id: 'api-discovery',
    title: '先查集群支持什么，再查字段怎么填',
    goal: '用 api-resources 找资源类型，用 explain 查指定版本的字段定义，把 API 能力与当前身份的授权分开。',
    notes: [
      '本组命令按 kubectl v1.37.1 的帮助核对。假定已确认练习 context 为 training，允许读取 API 发现信息和 OpenAPI 定义；资源类型与字段以目标集群实际提供的版本为准。',
      'api-resources 列出资源类型而非对象实例。--namespaced=true 筛出按命名空间管理的类型，不是查询某个命名空间；--verbs=list,watch 要求类型同时支持两个动作。',
      'explain 读字段说明，get 读对象当前值。要核对当前身份的某项权限，可用 auth can-i 指明动作、资源和命名空间，不需要尝试修改对象。',
    ],
    sources: [
      { label: 'kubectl api-resources：作用域、API 组和动作过滤', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_api-resources/' },
      { label: 'kubectl explain：字段路径与 API 版本', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_explain/' },
      { label: 'kubectl auth can-i：核对一项授权', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_auth/kubectl_auth_can-i/' },
    ],
    questions: [
      {
        id: 'discover-watchable', kind: 'command',
        stem: '要做一份资源类型清单：只收 apps 组中按命名空间管理、同时支持 list 和 watch 的类型，并显示 VERBS 列。选哪条？',
        choices: [
          ['kubectl api-resources --api-group=apps --namespaced=true --verbs=list -o wide', '只要求支持 list；显示了 VERBS 列，但没有按 watch 能力筛选。'],
          ['kubectl api-resources --api-group=apps --namespaced=true --verbs=list,watch -o wide', '组、作用域和两个动作都用于过滤；wide 同时显示匹配类型的动作清单。'],
          ['kubectl api-resources --api-group=apps --namespaced=false --verbs=list,watch -o wide', 'false 选择集群作用域的类型，方向与要求相反。'],
          ['kubectl api-resources --api-group=apps --namespaced=true --verbs=list,watch -o name', '过滤条件正确，但 name 只打印资源名，不显示 VERBS 列。'],
        ], answer: 1,
      },
      {
        id: 'discovery-not-access', kind: 'output',
        stem: '同一练习身份得到下面两段结果。对 orders/cart 这个 Deployment，哪项权限结论有证据？',
        evidence: '模拟摘录：kubectl api-resources --api-group=apps -o wide（节选列）\nNAME          NAMESPACED   VERBS\ndeployments   true         create,delete,deletecollection,get,list,patch,update,watch\n模拟输出：kubectl auth can-i patch deployments.apps/cart -n orders\nno',
        choices: [
          ['可以用 patch，因为 VERBS 中有 patch', 'VERBS 来自资源发现，不是这个身份获准执行的动作清单。'],
          ['不能，因为 apps 组的 Deployment 没有 patch 接口', '发现结果明确列了 patch。can-i 的 no 是授权判断，不是接口不存在。'],
          ['不能对 orders 中的 Deployment 做任何修改，连 update 也已查明被拒绝', '这里只询问了 patch；update 是另一个动作，不能从此次回答推断。'],
          ['API 支持 patch，但当前身份不能对 orders/cart 执行 patch', '第一段列的是资源类型支持的动作；第二段询问这个身份对指定对象的权限，回答是 no。两条命令都没有修改对象。'],
        ], answer: 3,
      },
      {
        id: 'explain-versioned-field', kind: 'case',
        stem: '还没有创建练习 Deployment。你要查 apps/v1 中 spec.minReadySeconds 的含义和类型，而不是某个实例配置了几秒。选哪条？',
        choices: [
          ['kubectl explain deployments.spec.minReadySeconds --api-version=apps/v1', '字段路径指到 minReadySeconds，版本锁定为 apps/v1；查询的是服务端提供的定义，不需要实例名。'],
          ['kubectl get deployment cart -n orders -o yaml', '返回已存在对象的内容，不是指定 API 版本的字段手册。'],
          ['kubectl explain deployments.status.readyReplicas --api-version=apps/v1', '同一版本中，readyReplicas 描述当前就绪副本数，不是 spec 中的时间字段。'],
          ['kubectl api-resources --api-group=apps -o wide', '能找资源类型与动词，但不展开对象内部的字段说明。'],
        ], answer: 0,
      },
    ],
  },
  {
    id: 'get-select-project',
    title: '从 Pod 清单筛出对象，再只打印需要的列',
    goal: '组合标签和字段选择器筛选 Pod，并按交接需要选择 name、JSONPath 或完整 JSON 输出。',
    notes: [
      '-l 按标签过滤，--field-selector 按资源支持的字段过滤；两者同时使用时必须都满足。Pod 支持 status.phase，但不能把任意 JSONPath 路径当作字段选择器。',
      '选择器决定哪些对象返回，-o 决定怎么打印。JSONPath 处理列表时从 .items 开始；按名字 get 单个对象时直接从 .metadata、.spec 等字段开始。本关模板采用 POSIX shell 引号。',
    ],
    sources: [
      { label: 'kubectl get：选择器与输出格式', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/' },
      { label: 'Kubernetes：各类资源支持的字段选择器', url: 'https://kubernetes.io/docs/concepts/overview/working-with-objects/field-selectors/' },
      { label: 'kubectl JSONPath：range、分隔符与引号', url: 'https://kubernetes.io/docs/reference/kubectl/jsonpath/' },
    ],
    questions: [
      {
        id: 'select-label-and-phase', kind: 'command',
        stem: 'orders 中有多个练习应用。只列出带 app=cart 标签且阶段为 Pending 的 Pod，结果每行形如 pod/cart-3。哪条命令满足要求？',
        choices: [
          ['kubectl get pods -n orders -l app=cart -o name', '限制了应用，但没限制阶段，也会列出该应用处于其他阶段的 Pod。'],
          ['kubectl get pods -n orders -l app=cart --field-selector=status.phase=Pending -o wide', '对象范围正确，但 wide 输出带表头的扩展表格，不是每行一个资源名。'],
          ['kubectl get pods -n orders -l app=cart --field-selector=status.phase=Pending -o name', '标签和阶段取交集，name 再把每个结果打印成资源类型/名称。'],
          ['kubectl get pods -n orders --field-selector=status.phase=Pending -o name', '限制了阶段，但会混入这个命名空间内其他应用的 Pending Pod。'],
        ], answer: 2,
      },
      {
        id: 'jsonpath-list-rows', kind: 'output',
        stem: '按所示 items 顺序，下面的 JSONPath 模板会打印什么？',
        evidence: '模拟返回列表（节选）：\n{"items":[{"metadata":{"name":"cart-3"},"spec":{"nodeName":"lab-a"}},{"metadata":{"name":"cart-8"},"spec":{"nodeName":"lab-b"}}]}\n命令：kubectl get pods -n orders -l app=cart -o jsonpath=\'{range .items[*]}{.metadata.name}{"="}{.spec.nodeName}{"\\n"}{end}\'',
        choices: [
          ['cart-3=lab-a\ncart-8=lab-b', 'range 逐个进入 Pod，从同一对象取名称和节点名；模板在两字段之间写等号，在每条记录后写换行。'],
          ['cart-3 cart-8\nlab-a lab-b', '没有先遍历所有名称再遍历所有节点；两个字段在同一个 range 内。'],
          ['pod/cart-3=lab-a\npod/cart-8=lab-b', '这里取的是 metadata.name，没有使用 -o name，也没有在模板里写 pod/ 前缀。'],
          ['cart-3=lab-acart-8=lab-b', '模板在 end 之前显式输出换行，两条记录不会粘在一起。'],
        ], answer: 0,
      },
      {
        id: 'one-object-json', kind: 'case',
        stem: '另一个脚本只接收单个 Pod 的 JSON 对象（根上就有 metadata、spec、status），不接收列表或文本摘要。输入固定为 orders/cart-3。该传哪条命令的输出？',
        choices: [
          ['kubectl get pods -n orders --field-selector=metadata.name=cart-3 -o json', '尽管列表最多匹配一项，按选择器列举仍返回带 items 的列表，根不是 Pod。'],
          ['kubectl get pod cart-3 -n orders -o name', '目标正确，但只输出 pod/cart-3 这一行标识符。'],
          ['kubectl get pod cart-3 -n orders -o yaml', '返回单个对象，但序列化为 YAML；不能当作题中要求的 JSON 输入。'],
          ['kubectl get pod cart-3 -n orders -o json', '按名字读一个对象，再序列化为 JSON；脚本不必剥离列表或解析终端表格。'],
        ], answer: 3,
      },
    ],
  },
  {
    id: 'wait-for-ready',
    title: '给就绪条件设一个等待期限',
    goal: '对已存在的练习 Pod 有界等待 Ready，区分条件、阶段和 wait 超时各自能证明什么。',
    notes: [
      'kubectl wait 观察对象，不会把对象改成就绪。--for=condition=Ready 默认等 Ready=True；--timeout=45s 最多等 45 秒，--timeout=0s 只检查一次。',
      'Pod 的 status.phase 是一个值，而 status.conditions 是一组按 type 区分的条件。容器都就绪后，额外配置的 readinessGates 仍可能让整个 Pod 的 Ready 为 False。',
    ],
    sources: [
      { label: 'kubectl wait：条件值与超时', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_wait/' },
      { label: 'Kubernetes：Pod 阶段、条件和就绪门控', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/' },
    ],
    questions: [
      {
        id: 'bounded-ready-wait', kind: 'command',
        stem: 'orders/cart-3 已存在且尚未就绪。要在这个 Pod 的 Ready 条件变为 True 时立即结束，最多等 45 秒。选哪条？',
        choices: [
          ['kubectl wait -n orders pod/cart-3 --for=condition=Ready --timeout=0s', '目标条件正确，但 0s 只检查当前状态，不等待后续变化。'],
          ['kubectl wait -n orders pod/cart-3 --for=condition=Ready --timeout=45s', '按名字限定到一个 Pod；默认目标值为 True，条件提前满足就返回，不必等满 45 秒。'],
          ['kubectl wait -n orders pod/cart-3 --for=condition=Ready=False --timeout=45s', '等待的是 Ready 为 False，恰好与交接条件相反。'],
          ["kubectl wait -n orders pod/cart-3 --for=jsonpath='{.status.phase}'=Running --timeout=45s", '等的是阶段 Running，不是 Ready 条件；可能在 Pod 未就绪时就返回。'],
        ], answer: 1,
      },
      {
        id: 'ready-gate', kind: 'output',
        stem: '同一 Pod 的观察者正在等 condition=Ready。根据当前快照，为什么还不能把它记成“等待成功”？',
        evidence: '模拟字段摘录：Pod cart-3\nspec.readinessGates: [{conditionType: lab.example/approved}]\nstatus.phase: Running\nstatus.conditions:\n  ContainersReady       True\n  lab.example/approved  False\n  Ready                 False',
        choices: [
          ['Running 已经满足 wait；只是 get 的 READY 列还没刷新', '命令不等 phase=Running；快照里实际要等的 Ready 条件仍是 False。'],
          ['ContainersReady=True 就是 Ready=True 的另一种拼法', '两者是不同的条件；这里前者为 True，但配置了额外的就绪门控。'],
          ['容器虽已就绪，额外门控却为 False，Pod 的 Ready 条件尚未满足', 'readinessGates 引用的条件还没有变为 True；Ready=False 才是与此次 wait 直接对应的状态。'],
          ['wait 会负责把 lab.example/approved 设为 True，再结束', 'wait 是观察者，不负责写业务门控条件。'],
        ], answer: 2,
      },
      {
        id: 'after-wait-timeout', kind: 'case',
        stem: '等 45 秒得到下面的结果。交班时还想知道这一个 Pod 此刻的条件和近期事件，下一步怎么做？',
        evidence: '模拟输出：kubectl wait -n orders pod/cart-3 --for=condition=Ready --timeout=45s\nerror: timed out waiting for the condition on pods/cart-3',
        choices: [
          ['记录“期限内未观察到 Ready=True”，再用 kubectl describe pod cart-3 -n orders 查当前条件与近期事件', '超时是这次观察的结果，不是根因。随后取得的快照可能已变化，应分开记录时间。'],
          ['记为“Pod 已被删除”，不必核对对象是否还在', '等待就绪超时并非删除通知，不能据此判断对象不存在。'],
          ['记为“探针连续失败 45 秒”，把超时当作完整探针历史', 'wait 没有报告每次探针的结果；未就绪还可以有其他原因。'],
          ['把 --timeout 改成 0s 再等到它就绪', '0s 不表示无限等待，只会检查一次，也不给出近期事件。'],
        ], answer: 0,
      },
    ],
  },
  {
    id: 'declarative-preview',
    title: '提交清单前，先看服务端预演和差异',
    goal: '用 server dry-run 看拟议对象，用 diff 核对现状与拟议状态，区分发现差异、无法比较与变更已生效。',
    notes: [
      '独立模拟：已确认 training；cart-service.yaml 只含 orders/cart 这个练习 Service，不含敏感数据。本关工单仅准预演，不准持久化；假定前两题的练习身份具备所需 API 权限。',
      '服务端 dry-run（Kubernetes v1.19 起稳定）和 Server-Side Apply（v1.22 起稳定）是两件事：--server-side 选择合并方式，--dry-run=server 才要求服务端处理后不保存。diff 也要访问 API，比较现状与预演结果，不会持久化拟议变更。',
      '服务端预演仍须通过相应的授权与准入检查；只有 get 权限不一定够。没有明确的预演许可就只看现有材料。预演不是锁，之后对象或策略改变，结果也可能改变。',
    ],
    sources: [
      { label: 'Kubernetes API：服务端 dry-run 及其授权', url: 'https://kubernetes.io/docs/reference/using-api/api-concepts/#dry-run' },
      { label: 'Kubernetes：Server-Side Apply 的合并语义', url: 'https://kubernetes.io/docs/reference/using-api/server-side-apply/' },
      { label: 'kubectl apply：dry-run 策略与输出', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/' },
      { label: 'kubectl diff：比较内容与退出码', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_diff/' },
    ],
    questions: [
      {
        id: 'server-preview-yaml', kind: 'command',
        stem: '审核人要看 API 服务器按 Server-Side Apply 合并清单后的拟议对象 YAML，不要差异片段，也不能保存。选哪条？',
        choices: [
          ['kubectl --context training -n orders get service cart -o yaml', '只读取当前已保存的 Service，没有把候选清单送去合并。'],
          ['kubectl --context training -n orders apply --dry-run=client -f cart-service.yaml -o yaml', '客户端预演不让服务器执行本次 apply 的合并和准入，不能代替服务端返回的拟议对象。'],
          ['kubectl --context training -n orders diff --server-side -f cart-service.yaml', '这是安全的服务端差异预演，输出的是变化片段，不是要求的对象 YAML。'],
          ['kubectl --context training -n orders apply --server-side --dry-run=server -f cart-service.yaml -o yaml', '用服务端合并，要求不持久化，再将返回的拟议对象按 YAML 打印。'],
        ], answer: 3,
      },
      {
        id: 'diff-exit-one', kind: 'output',
        stem: '比较使用默认 diff 工具。仅凭下面的预演可以在审核单上写什么？',
        evidence: '模拟输出：kubectl --context training -n orders diff --server-side -f cart-service.yaml（节选）\n@@ -12,3 +12,3 @@\n   - name: http\n     port: 80\n-    targetPort: 8080\n+    targetPort: 8081\n退出码：1',
        choices: [
          ['Service 对外的 port 将由 80 改为 8081', 'port: 80 是未变的上下文行；带减号和加号的是 targetPort。'],
          ['当前 targetPort 是 8080，拟议值是 8081；退出码 1 表示有差异，没有写入 Service', '减号来自现状，加号来自预演；diff 用 0 表示无差异、1 表示有差异、大于 1 表示出错。'],
          ['退出码非零说明比较失败，这段差异没有意义', 'diff 的退出码 1 专门表示比较发现了差异，不是工具错误。'],
          ['退出码 1 表示已更新一项字段，后端现在已接收 8081 流量', 'diff 的退出码不是更新计数；预演既未保存变更，也没有测试流量。'],
        ], answer: 1,
      },
      {
        id: 'preview-not-authorized', kind: 'case',
        stem: '另一份交接材料只给你本地清单和下列预演记录，你没有新的 API 操作许可。审核单的“有无差异”该怎样填？',
        evidence: '模拟预演记录（节选）\n对 orders/cart 的服务端 diff：Forbidden，当前身份不允许 patch services\n未生成差异片段；退出码：2',
        choices: [
          ['填“无差异”，因为没有任何加号或减号', '没有生成比较结果，与成功比较后没有差异不同；后者的退出码是 0。'],
          ['填“清单的 YAML 语法错误”，因为工具返回 2', '大于 1 只说明出错，这条错误明确指向 patch 授权，不是 YAML 解析。'],
          ['填“未能比较”，注明服务端预演被拒绝；保留记录，不再发请求', '不持久化不等于不鉴权。现有材料不足以判断差异，应由有预演许可且具备所需权限的人核对。'],
          ['填“有差异”，因为拒绝 patch 说明服务器发现了待改字段', '授权失败不能证明新旧对象不同；这里没有得到可用于比较的拟议状态。'],
        ], answer: 2,
      },
    ],
  },
];
