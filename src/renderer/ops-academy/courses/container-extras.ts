import type { Lesson } from '../types.js';

export const dockerExtraLessons: Lesson[] = [
  {
    id: 'exited-volume-evidence', title: '导出容器已退出，校样文件也消失了吗？',
    goal: '从一次性导出任务的记录中，区分进程退出、容器可写层大小、命名卷是否存在和文件是否交付。',
    notes: [
      '这是隔离开发机的模拟交接。proof-export 已退出，容器对象仍在；工单只允许读引擎元数据，不启动任务，也不打开卷里的文件。',
      '先用容器 Mounts 找到输出目录对应的卷，再按卷名核对卷对象。命名卷的生命周期独立于容器进程；容器退出不会使卷跟着消失。',
      'SizeRw 只计容器可写层，不计挂载卷。确认某个文件交付，需要对应批次的交付回执或受权的文件核验记录，不能用退出码或卷的存在代替。',
    ],
    sources: [
      { label: 'Docker：卷的生命周期与挂载', url: 'https://docs.docker.com/engine/storage/volumes/' },
      { label: 'Docker inspect：SizeRw 和格式化查询', url: 'https://docs.docker.com/reference/cli/docker/inspect/' },
      { label: 'Docker volume inspect：按名读取卷对象', url: 'https://docs.docker.com/reference/cli/docker/volume/inspect/' },
    ],
    questions: [
      {
        id: 'check-volume-object', kind: 'command',
        stem: '校样批次 P24 的挂载记录已经找到。现在只差一项：在同一引擎中按确切的卷名查这个卷是否仍存在，只打印卷名。该读哪一项？',
        evidence: '模拟摘录：proof-export，状态 exited\nMounts：[Type=volume，Name=proof_pages，Destination=/out]\n导出目录：/out',
        choices: [
          ["docker inspect --type container --format '{{.Name}}' proof-export", '能找到原容器对象，但输出的是容器名，不是查询卷所得的结果。'],
          ["docker volume inspect --format '{{.Name}}' proof_pages", 'Mounts 已给出准确的卷名。单独查询该卷能确认它在查询时存在，而且不会启动导出任务。'],
          ["docker volume inspect --format '{{.Name}}' proof-export", 'proof-export 是容器名；即使有一个同名卷，也不是摘录中挂到 /out 的卷。'],
          ['docker volume ls --format "{{.Name}}"', '列出引擎中的卷名，没有按给定名字限定查询，范围超出要求。'],
        ], answer: 1,
      },
      {
        id: 'layer-is-not-output', kind: 'output',
        stem: '输出目录就是命名卷的挂载点。有人看到 512 就把“本批文件总量”填为 512 字节。哪条更正有依据？',
        evidence: '模拟摘录：容器 proof-export\ninspect --size 的 SizeRw：512 字节\nMounts：Type=volume，Name=proof_pages，Destination=/out\n任务单：本批校样若生成，会写到 /out',
        choices: [
          ['512 字节是输出卷还剩的空间', 'SizeRw 并不测量卷文件系统的剩余空间。'],
          ['原镜像总大小是 512 字节', 'SizeRw 不是镜像大小，镜像层不是这项统计的对象。'],
          ['挂有命名卷，说明这批至少交付了一个文件', '挂载描述的是数据会写到哪里，不描述应用是否真的生成文件。'],
          ['512 字节来自容器可写层，这份记录没有给出校样文件总量', '挂载在 /out 的命名卷独立于容器可写层，不能从该层的大小推得本批文件大小。'],
        ], answer: 3,
      },
      {
        id: 'receipt-for-this-batch', kind: 'case',
        stem: '你只能根据现有回执写交班结论，不能重跑任务。哪一条既保留了有用线索，又没有替 P24 签收？',
        evidence: '模拟交班记录\nP24 导出容器：Exited (0)；配置的输出卷：proof_pages\n卷查询：proof_pages 仍存在\n交付回执存档：只找到 P23 的签收单',
        choices: [
          ['P24 进程已正常退出，输出卷尚在；缺少 P24 回执，交付结果待核', '退出状态、卷对象、批次回执分别回答三个问题。上一批的签收单不能确认这一批的结果。'],
          ['P24 已签收，因为相邻两批使用同一个输出卷', '同一卷可以承载多批数据，不会自动为新批次生成签收证据。'],
          ['P24 的文件确定已丢失，因为容器已经退出', '停止进程不是移除命名卷或检查文件的动作。'],
          ['P24 一定没有生成文件，因为没有找到它的签收单', '没有交付回执只能记为未核实，不能据此判断文件从未生成。'],
        ], answer: 0,
      },
    ],
  },
  {
    id: 'compose-image-drift', title: '配置改成 v4，为什么预览还是 v3？',
    goal: '分别读取 Compose 配置与已创建容器所用镜像，并识别“重启旧容器”和“采用新配置”的差别。',
    notes: [
      '独立模拟：Compose v2 的本机端点、项目 proof 和配置文件已核对。web 只有一个运行实例。本关只读已脱敏的配置与交班记录。',
      'config --images 报告配置解析出的镜像引用；compose images web 查看已创建的 web 容器使用的镜像。回答“配置拟用什么”和“现在用了什么”要分别取证。',
      'docker restart 是有中断的写操作，重启原容器，不按修改后的 Compose 文件重建。采用新镜像需另走获批的发布流程；比较引用本身不证明镜像内容不同。',
    ],
    sources: [
      { label: 'Docker Compose：列配置中的镜像引用', url: 'https://docs.docker.com/reference/cli/docker/compose/config/' },
      { label: 'Docker Compose：列已创建容器使用的镜像', url: 'https://docs.docker.com/reference/cli/docker/compose/images/' },
      { label: 'Docker：restart 重启现有容器', url: 'https://docs.docker.com/reference/cli/docker/container/restart/' },
    ],
    questions: [
      {
        id: 'actual-service-image', kind: 'command',
        stem: '同事已经查过配置。还需要一张只针对本项目 web 服务、由它已创建的容器生成的镜像表，不要本机其他镜像。哪条合适？',
        choices: [
          ['docker compose config --images', '读项目配置，即使没有创建实例也可能列出镜像，不是容器使用记录。'],
          ['docker images proof-web', '查本地镜像库存，不区分是否被 web 服务的容器使用。'],
          ['docker compose images web', 'images 的数据来自已创建的项目容器，web 服务参数把范围收窄到目标服务。'],
          ['docker compose config --services', '输出服务名，不会把已创建容器对到镜像。'],
        ], answer: 2,
      },
      {
        id: 'reference-versus-bytes', kind: 'output',
        stem: '这份快照足以让交接单确认哪项差异？',
        evidence: '模拟输出（本次配置只有 web 服务）\ndocker compose config --images → proof-web:v4\ndocker compose images web（摘录）：容器 proof-web-1，仓库 proof-web，标签 v3，镜像 ID 31cab2…',
        choices: [
          ['配置写的是 v4，现有实例的镜像记录是 v3；没有 v4 的镜像 ID 用来比较内容', '可以比较所示引用。不同标签可以指向同一镜像，不能仅凭标签断言应用代码不同。'],
          ['proof-web-1 的创建配置一定已换为 v4', 'config 处理的是本次项目文件，不是把新配置写回已创建的容器。'],
          ['v3 与 v4 镜像的每一个文件都不同', '标签名不能证明内容不同，更不能列出文件级差异。'],
          ['本机只有 v3，没有 v4', 'compose images web 显示已有服务容器使用什么，不是本机所有镜像的盘点。'],
        ], answer: 0,
      },
      {
        id: 'restart-is-not-an-upgrade', kind: 'case',
        stem: '另一份记录里，维护者已在批准的窗口对 proof-web-1 完成了一次普通容器重启；容器 ID 未变。工单要确认 v4 已发布，你没有进一步变更权限。怎么填？',
        choices: [
          ['填“v4 已采用”，因为重新启动时总会重新解析 Compose 文件', '普通容器重启作用于已有容器，不会让 Compose 按文件重建。'],
          ['填“v4 不可拉取”，因为本次回读仍是旧容器', '没有拉取尝试或相应错误，无法定位到镜像仓库。'],
          ['填“镜像已切换”，只把应用可用性留作待核', '重启记录没有证明第一步的镜像切换，不宜直接进入新版本验收。'],
          ['填“仅确认旧容器重启，未证实采用 v4”，交给发布负责人核对后续流程', '重启动作不更新已有容器的镜像。把已证实的动作与尚待批准、验收的发布分开。'],
        ], answer: 3,
      },
    ],
  },
];

export const kubernetesExtraLessons: Lesson[] = [
  {
    id: 'config-consumption', title: '同一份 ConfigMap，为什么三个读者看到不同值？',
    goal: '从 API 对象、卷的挂载方式和应用读取行为三个层次核对一次配置更新。',
    notes: [
      '独立模拟：已确认练习上下文与 orders 命名空间；使用可变的普通 ConfigMap。工单只需记录其身份、引用与加载方式，不要打印配置内容。',
      'UID 用来识别对象；同一 UID 的 resourceVersion 改变，说明对象版本变了，但不单独证明哪个键改了。它也不是 Pod 已经收到或应用已经加载新值的回执。',
      '普通 ConfigMap 整卷挂载的文件最终会更新，进程还要再读文件才可能用到新值。subPath 挂载不接收后续更新；由 ConfigMap 注入的环境变量不会随对象变更而在已有进程中刷新。',
    ],
    sources: [
      { label: 'Kubernetes：ConfigMap 的卷、subPath 和环境变量', url: 'https://kubernetes.io/docs/concepts/configuration/configmap/' },
      { label: 'Kubernetes API：resourceVersion', url: 'https://kubernetes.io/docs/reference/using-api/api-concepts/' },
      { label: 'kubectl get：限定输出列', url: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/' },
    ],
    questions: [
      {
        id: 'record-config-identity', kind: 'command',
        stem: '只交接 orders/proof-settings 这个 ConfigMap 的 UID 和 resourceVersion。哪条命令恰好输出这两列，不打印配置值？',
        choices: [
          ['kubectl get configmap/proof-settings -n orders -o name', '能选中目标，却只显示资源类型和名称，没有 UID 或对象版本。'],
          ['kubectl get configmap/proof-settings -n orders -o custom-columns=UID:.metadata.uid,RV:.metadata.resourceVersion', '按名选择一个 ConfigMap，将显示列限定为它的身份与本次读取到的版本。'],
          ['kubectl get pod/proof-reader -n orders -o custom-columns=UID:.metadata.uid,RV:.metadata.resourceVersion', '虽然列名相同，但读取的是 Pod 对象，不是它引用的 ConfigMap。'],
          ['kubectl get configmap/proof-settings -n orders -o custom-columns=NAME:.metadata.name,NS:.metadata.namespace', '这两列说明对象名称和所在命名空间，不能区分同名重建或记录版本变化。'],
        ], answer: 1,
      },
      {
        id: 'subpath-versus-directory', kind: 'output',
        stem: '已知管理员刚更新了同一 ConfigMap 中的 layout.cfg。一段时间后 A、B 都按路径重新打开文件（不是沿用旧句柄）。只看投射机制，谁能等到这次更新？',
        evidence: '模拟 Pod 规格：volumes[settings].configMap.name=proof-settings（未设置 items，键名即文件名）\nA：volumeMounts.name=settings，mountPath=/rules（整卷）\nB：volumeMounts.name=settings，mountPath=/rule.cfg，subPath=layout.cfg\n两组 Pod 和容器自更新前起一直未替换',
        choices: [
          ['只有 B，因为指定键名就等于订阅那个键', 'subPath 选取卷内子路径，并不订阅更新；B 的现有挂载不会随 ConfigMap 变化而刷新。'],
          ['A 和 B 都会在 API 写入成功的同一秒刷新', '普通卷存在传播延迟，subPath 挂载更不接收这种更新。'],
          ['A 最终能从 /rules/layout.cfg 读到更新，B 的现有 subPath 挂载不会收到它', '两者用同一个卷源，差异在挂载方式。即使 B 重开路径，也不会使既有 subPath 挂载切到新内容。'],
          ['A 和 B 都需要修改 ConfigMap 的名字才有可能看到新内容', '同名可变 ConfigMap 的更新可以传播到普通整卷挂载，无需更名。'],
        ], answer: 2,
      },
      {
        id: 'environment-reader', kind: 'case',
        stem: '第三个读者 C 没有挂卷，进程从更新前一直运行。应用负责人问“等一会再读环境变量，能否自动切换？”如何答复？',
        evidence: '模拟规格：env[LAYOUT].valueFrom.configMapKeyRef = proof-settings / layout.cfg\n变更单：该键的更新已完成；C 的进程未替换',
        choices: [
          ['不会自动刷新。现有进程的环境仍是启动时的值；若要采用新值，另行安排获批的 Pod 替换并验收', '环境变量不是卷文件。API 更新并不重写现有进程环境，本次只读工单也不包含变更授权。'],
          ['会刷新，只需等待普通 ConfigMap 卷的同步周期', 'C 并未挂载卷，卷文件的传播机制不适用于进程环境。'],
          ['会刷新，只要 C 的程序再次读取同名环境变量', '再次读取的是进程已有的环境，不是向 Kubernetes API 重新读取配置。'],
          ['C 一定没有使用 ConfigMap，因为没有 volumeMounts', 'env.valueFrom.configMapKeyRef 是独立于挂卷的 ConfigMap 消费方式。'],
        ], answer: 0,
      },
    ],
  },
  {
    id: 'startup-backoff-timeline', title: '把 CrashLoopBackOff 对到一次启动探针失败',
    goal: '区分当前重启退避与上一次终止，利用同一 Pod 的探针配置和事件判断本次重启由谁触发。',
    notes: [
      '独立模拟：orders 中校样服务的 web 容器有启动、存活和就绪探针，restartPolicy 为 Always。启动探针首次成功前，同一容器的存活、就绪探针尚不执行。',
      'CrashLoopBackOff 表示此刻在等待下一次重启，不是退出原因的名称。spec 描述怎么检查，status 描述状态，事件可以把一次失败与触发重启的动作对起来。',
      '探针的 failureThreshold 是连续失败次数，不是累计重启次数。达到启动探针失败阈值能触发容器重启，但不能仅凭探针超时定位应用为什么慢。',
    ],
    sources: [
      { label: 'Kubernetes：启动、存活和就绪探针', url: 'https://kubernetes.io/docs/concepts/workloads/pods/probes/' },
      { label: 'Kubernetes：探针阈值与动作', url: 'https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/' },
      { label: 'Kubernetes：容器状态与 CrashLoopBackOff', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/' },
    ],
    questions: [
      {
        id: 'select-startup-threshold', kind: 'command',
        stem: 'orders/proof-reader 有 web 和 audit 两个容器。工单要读实际 Pod 上 web 的启动探针连续失败阈值，不是控制器模板或重启次数。选哪条？',
        choices: [
          [`kubectl get pod/proof-reader -n orders -o jsonpath='{.spec.containers[?(@.name=="audit")].startupProbe.failureThreshold}'`, '探针类型正确，却选了 audit 边车，不能代替 web 的设置。'],
          [`kubectl get pod/proof-reader -n orders -o jsonpath='{.spec.containers[?(@.name=="web")].livenessProbe.failureThreshold}'`, '这是存活探针的阈值，不是同一容器的启动探针阈值。'],
          [`kubectl get pod/proof-reader -n orders -o jsonpath='{.status.containerStatuses[?(@.name=="web")].restartCount}'`, 'restartCount 是状态里的重启计数，并非探针规格。'],
          [`kubectl get pod/proof-reader -n orders -o jsonpath='{.spec.containers[?(@.name=="web")].startupProbe.failureThreshold}'`, '先在实际 Pod 的常规容器中按名选择 web，再读取 startupProbe.failureThreshold。'],
        ], answer: 3,
      },
      {
        id: 'separate-trigger-from-cause', kind: 'output',
        stem: '下列摘录来自同一 UID 的 Pod，事件均指向 web 的同一次启动。能确认哪条因果关系？',
        evidence: '模拟时间线（节选）\n09:12:10–09:12:30  事件：Startup probe failed，连续三次超时\n09:12:30  kubelet 事件：Container web failed startup probe, will be restarted\n09:12:34  web 当前 state.waiting.reason=CrashLoopBackOff\n本轮启动探针未成功，failureThreshold=3',
        choices: [
          ['当前 CrashLoopBackOff 就是上一个容器进程返回的退出码', '这是 Waiting 状态的原因字符串，不是上一进程的数值退出码。'],
          ['本轮启动探针连续失败后，kubelet 触发重启；快照时正退避，但超时的应用原因未明', '事件明确记录了重启动作及触发源，当前状态给出了观察时点；两者均未解释应用内部为何未按时响应。'],
          ['存活探针已先运行并触发本次重启', '本轮启动探针尚未成功，存活探针未接手；触发源也与事件记录不符。'],
          ['三次探针失败说明进程在这 20 秒恰好重启三次', '阈值统计的是同一轮的连续探针失败次数，不是一失败就重启一次。'],
        ], answer: 1,
      },
      {
        id: 'next-attempt-evidence', kind: 'case',
        stem: '下一次启动时，web 在第 2 次启动探针检查就成功，随后出现就绪探针失败。现在能交接哪项结论？',
        evidence: '模拟记录：同一 web 容器实例、未发生后续重启\n09:14:05  启动探针成功\n09:14:16  就绪探针失败，web.ready=false\n09:14:20  web.state=running，web.ready=false',
        choices: [
          ['启动探针会在此实例余下的生命周期里继续与就绪探针轮流执行', '启动探针对本次容器实例成功一次后便完成任务，不会像周期存活检查一样继续执行。'],
          ['第 2 次检查成功说明此前从未有过 CrashLoopBackOff', '新一轮成功与上一轮失败、退避并不矛盾，不会改写此前的时间线。'],
          ['本次已通过启动检查，但采样时 web 尚未就绪；运行中与未就绪可以同时成立', '启动探针成功后才由常规探针接手。就绪失败影响就绪状态，本身不会像启动探针达到失败阈值那样要求重启。'],
          ['只要启动探针成功，就可以忽略之后的就绪结果', '两种探针回答不同问题；通过启动检查不能保证容器此后能提供服务。'],
        ], answer: 2,
      },
    ],
  },
];
