import type { CommandCard } from '../kubectl-reference.js';

const docs = 'https://kubernetes.io/docs/';
const pod = 'proof-web-79d6bbf975-4rt7d';

export const kubectlExtra: CommandCard[] = [
  {
    id: 'kube-extra-container-budget', group: '资源请求与配额', task: '逐个核对这个 Pod 的 CPU 请求和内存上限',
    command: `kubectl get pod/${pod} -n orders -o jsonpath='{range .spec.containers[*]}{.name}{"\\t"}{.resources.requests.cpu}{"\\t"}{.resources.limits.memory}{"\\n"}{end}'`, effect: 'read',
    detail: '把 Pod 名换成工单中已核实的名字。每行是一个常规容器、它的 CPU request 和内存 limit；空字段表示此处未设置，不是用量为零。不能把这些列直接当作整个 Pod 的有效预算。',
    source: `${docs}concepts/configuration/manage-resources-containers/`,
  },
  {
    id: 'kube-extra-quota', group: '资源请求与配额', task: '新建副本前，查看命名空间配额已经记了多少',
    command: 'kubectl describe resourcequota/team-budget -n orders', effect: 'read',
    detail: '在已知的配额对象中对照同一资源行的 Used 与 Hard。例如 requests.cpu 统计的是计入配额的请求量，不是 CPU 实测用量；其他配额或策略仍可能约束新副本。',
    source: `${docs}concepts/policy/resource-quotas/`,
  },
  {
    id: 'kube-extra-limit-range', group: '资源请求与配额', task: '查未显式声明资源时可能套用的默认值',
    command: 'kubectl describe limitrange/container-defaults -n orders', effect: 'read',
    detail: '查看 Container 行的 Default Request、Default Limit 和 Min/Max。这是准入时的默认值或约束，不是回溯修改所有现存容器；要知道某个 Pod 实际拿到什么，仍需读它的 spec。',
    source: `${docs}concepts/policy/limit-range/`,
  },
  {
    id: 'kube-extra-preview-resources', group: '资源请求与配额', task: '经授权预演修改 web 容器的 CPU、内存预算',
    command: 'kubectl set resources deployment/proof-web -n orders -c web --requests=cpu=150m,memory=96Mi --limits=cpu=500m,memory=192Mi --dry-run=server -o yaml', effect: 'preview',
    detail: '仅在练习上下文、预演审批及相应写权限均已确认时使用。返回拟议 Deployment，可在模板中核对 web 的 requests/limits，不保存或替换副本；不代表后续创建 Pod 一定通过配额或调度。',
    source: `${docs}reference/kubectl/generated/kubectl_set/kubectl_set_resources/`,
  },
  {
    id: 'kube-extra-cron-clock', group: '定时任务与归属', task: '定时任务按什么时间表运行，是否暂停了后续调度？',
    command: 'kubectl get cronjob/proof-export -n orders -o custom-columns=CRON:.spec.schedule,TZ:.spec.timeZone,SUSPEND:.spec.suspend,LAST_SCHEDULE:.status.lastScheduleTime', effect: 'read',
    detail: 'schedule 是计划，lastScheduleTime 是上次成功调度的时间，不是工作成功完成的时间。未指定 timeZone 时使用控制器的本地时区；suspend 不会中止已启动的 Job。',
    source: `${docs}concepts/workloads/controllers/cron-jobs/`,
  },
  {
    id: 'kube-extra-job-result', group: '定时任务与归属', task: '从指定 Job 的条件判断有没有最终结果',
    command: `kubectl get job/proof-export-28935000 -n orders -o jsonpath='{range .status.conditions[*]}{.type}{"="}{.status}{"\\t"}{.reason}{"\\n"}{end}'`, effect: 'read',
    detail: '用实际 Job 名查询。找 Complete=True 或 Failed=True 这类终态；没有这两项时，不要把等待中的任务报成成功。Job 本次的结果不是整个 CronJob 的永久状态。',
    source: `${docs}concepts/workloads/controllers/job/`,
  },
  {
    id: 'kube-extra-job-pods', group: '定时任务与归属', task: '找出同一次 Job 执行留下的 Pod',
    command: 'kubectl get pods -n orders -l batch.kubernetes.io/job-name=proof-export-28935000 -o name', effect: 'read',
    detail: '用 Job 名而非 CronJob 名匹配标准标签。重试或并行执行可留下多个 Pod；若同名 Job 曾重建，还应核对 Pod 的控制者 UID，不能仅凭标签断定归属。',
    source: `${docs}concepts/workloads/controllers/job/`,
  },
  {
    id: 'kube-extra-job-owner', group: '定时任务与归属', task: '这个 Job 是由哪个 CronJob 控制的？',
    command: `kubectl get job/proof-export-28935000 -n orders -o jsonpath='{range .metadata.ownerReferences[*]}{.controller}{"\\t"}{.kind}{"/"}{.name}{"\\t"}{.uid}{"\\n"}{end}'`, effect: 'read',
    detail: '看 controller 为 true 的引用，核对 kind、name 和 UID。如果没有指向 CronJob 的控制者引用，就不能用名字里的时间后缀补出一层归属。',
    source: `${docs}concepts/overview/working-with-objects/owners-dependents/`,
  },
  {
    id: 'kube-extra-startup-probe', group: '事件与日志诊断', task: '慢启动的 web 容器配置了怎样的启动探针？',
    command: `kubectl get pod/${pod} -n orders -o jsonpath='{range .spec.containers[?(@.name=="web")]}{.startupProbe.httpGet.path}{"\\t"}{.startupProbe.periodSeconds}{"\\t"}{.startupProbe.failureThreshold}{"\\n"}{end}'`, effect: 'read',
    detail: '核实 Pod 和容器名，依次读 HTTP 路径、周期（秒）和连续失败阈值。路径空白也可能是其他探针类型。这些是探针配置，不是失败记录；启动探针成功前，存活和就绪探针不会接手。',
    source: `${docs}concepts/workloads/pods/probes/`,
  },
  {
    id: 'kube-extra-backoff-reason', group: '事件与日志诊断', task: '把这次重启退避与最近一次退出的线索分开',
    command: `kubectl get pod/${pod} -n orders -o jsonpath='{range .status.containerStatuses[*]}{.name}{"\\t"}{.state.waiting.reason}{"\\t"}{.lastState.terminated.reason}{"\\t"}{.lastState.terminated.exitCode}{"\\n"}{end}'`, effect: 'read',
    detail: '左侧 waiting.reason 是当前等待原因；右侧是同一容器前一次终止的原因和退出码，可能为空。CrashLoopBackOff 说明正在重启退避，不等于上次退出的具体原因。',
    source: `${docs}concepts/workloads/pods/pod-lifecycle/`,
  },
  {
    id: 'kube-extra-config-revision', group: '配置与挂载', task: '不打印配置值，记录 ConfigMap 的身份和版本',
    command: 'kubectl get configmap/proof-settings -n orders -o custom-columns=NAME:.metadata.name,UID:.metadata.uid,RV:.metadata.resourceVersion', effect: 'read',
    detail: '只在输出中保留三个元数据字段。相同 UID 下 RV 改变说明对象版本变了，不证明特定键值改变，更不证明应用已加载；不要把 RV 当时间戳或自行做减法。',
    source: `${docs}reference/using-api/api-concepts/`,
  },
  {
    id: 'kube-extra-config-volume', group: '配置与挂载', task: '从 Pod 卷名追到直接引用的 ConfigMap',
    command: `kubectl get pod/${pod} -n orders -o jsonpath='{range .spec.volumes[*]}{.name}{"\\t"}{.configMap.name}{"\\n"}{end}'`, effect: 'read',
    detail: '第一列是 Pod 卷名，第二列是直接 configMap 卷源的对象名。第二列为空并不能排除使用配置：projected 卷或环境变量的引用不在这个字段。',
    source: `${docs}concepts/configuration/configmap/`,
  },
  {
    id: 'kube-extra-config-subpath', group: '配置与挂载', task: '区分 web 容器挂的是整个配置卷还是一个子路径',
    command: `kubectl get pod/${pod} -n orders -o jsonpath='{range .spec.containers[?(@.name=="web")].volumeMounts[*]}{.name}{"\\t"}{.mountPath}{"\\t"}{.subPath}{"\\n"}{end}'`, effect: 'read',
    detail: '把挂载名与 spec.volumes 对上。直接挂载 ConfigMap 卷时，显式使用 subPath 的已有挂载不会收到后续更新；完整卷的文件则会最终更新，应用是否重新读取仍要另证。',
    source: `${docs}concepts/configuration/configmap/`,
  },
  {
    id: 'kube-extra-storage-class', group: '配置与挂载', task: '沿 PVC 的类名确认供应器和绑定时机',
    command: 'kubectl get storageclass/lab-disks -o custom-columns=NAME:.metadata.name,PROVISIONER:.provisioner,BINDING:.volumeBindingMode', effect: 'read',
    detail: '先核对 PVC 的 storageClassName，并确认有权读取该集群级对象，不加 -n。WaitForFirstConsumer 表示等待使用该声明的 Pod 出现后才进行绑定或供应，不是卷损坏的消息。',
    source: `${docs}concepts/storage/storage-classes/`,
  },
  {
    id: 'kube-extra-deployment-conditions', group: 'Deployment 发布控制', task: '把可用条件和发布进度条件分行交接',
    command: `kubectl get deployment/proof-web -n orders -o jsonpath='{range .status.conditions[*]}{.type}{"="}{.status}{"\\t"}{.reason}{"\\n"}{end}'`, effect: 'read',
    detail: 'Available=True 表示达到策略要求的最低可用性，不表示所有新副本都可用。Progressing 的 True 既可能是推进中，也可能是已完成，须结合 reason、当前模板和副本数判读。',
    source: `${docs}concepts/workloads/controllers/deployment/`,
  },
];
