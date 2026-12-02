import type { Lesson } from '../types.js';

const deployment = {label:'Kubernetes · Deployment 的修订、完成条件与进度期限', url:'https://kubernetes.io/docs/concepts/workloads/controllers/deployment/'};
const command = (verb: string) => ({label:`kubectl rollout ${verb} 官方参考`, url:`https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_${verb}/`});

export const rolloutLessons: Lesson[] = [
  {id:'rollout-history', title:'回滚第一步：查 revision 12 究竟是什么', goal:'认清目标集群、命名空间和 Deployment，再从保留的历史中核对指定版本的 Pod 模板。', notes:[
    '只读：先看 kubectl config current-context，再用 kubectl -n training rollout history deployment/catalog-api 列出保留的修订。revision 是这个 Deployment 的修订号，不是镜像标签、Git commit 或 Helm release 的版本号。',
    '只读：kubectl -n training rollout history deployment/catalog-api --revision=12 展示第 12 版 Pod 模板的细节。核对容器名称、镜像与关键模板差异；仅按 CHANGE-CAUSE 或“上一个”猜版本不可靠。',
    '只有修改 .spec.template 才会触发新的 Deployment rollout；单独调整副本数不是一次 Pod 模板修订。旧 ReplicaSet 会按 revisionHistoryLimit 等条件清理，历史可能不完整。',
  ],sources:[command('history'),deployment],questions:[
    {id:'inspect-twelve',kind:'command',stem:'工单写明要评估回到 revision 12。目标 context 已核准，当前只允许只读检查。哪条能直接看到这一版的模板细节？',choices:[
      ['kubectl -n training rollout history deployment/catalog-api','列修订号；不带 --revision 时默认是历史摘要，不是指定版本详情。'],
      ['kubectl -n training get deployment catalog-api -o yaml','读到的是当前对象，不会自动切换到旧模板。'],
      ['kubectl -n training rollout history deployment/catalog-api --revision=12','history 是查看；--revision 选保留下来的第 12 版，不会提交变更。'],
      ['kubectl -n training rollout status deployment/catalog-api --revision=12','status 用来观察 rollout 的进展，不能用来读取旧版模板。'],
    ],answer:2},
    {id:'absent-history',kind:'output',stem:'确认查询的是同一个 Deployment。现在只看到以下记录，但工单要求恢复 revision 12。下一步怎么做？',evidence:'模拟 history 摘要：\nREVISION   CHANGE-CAUSE\n14         <none>\n15         <none>',choices:[
      ['暂停执行，核实历史保留情况，并从批准的版本库或发布记录核对目标模板','当前信息没有证明 revision 12 可用；如果旧 RS 已被清理，不能假定 undo 可以找回。'],
      ['把 14 当成 12，因为它是列表中最旧的','最旧可见修订不等于指定修订。'],
      ['看到 CHANGE-CAUSE 为空就认定模板未改过','这只是变更说明缺失；不能据此否定修订存在。'],
      ['按容器镜像的 v12 标签直接认定就是 revision 12','镜像标签与 Deployment 修订号没有固定映射，模板还可能有其他差异。'],
    ],answer:0},
    {id:'version-trigger',kind:'case',stem:'先把期望副本数从 3 调整为 4，稍后才发布含新镜像的 Pod 模板。哪一步本身应触发新模板的滚动更新？',choices:[
      ['两步各产生一次新 Pod 模板修订','扩缩容不等于修改 Pod 模板。'],['只有副本数变化','它改变容量，不决定 Pod 模板版本。'],['必须等所有 Pod Ready 才算开始新修订','就绪是运行结果，开始新 rollout 的触发条件在期望模板。'],['新镜像导致 .spec.template 发生变化的那一步','容器镜像在 Pod 模板里，修改模板会触发 rollout。'],
    ],answer:3},
  ]},
  {id:'rollout-undo',title:'回到指定模板：预演、审批与执行',goal:'区别 history 的 --revision 和 undo 的 --to-revision；能说清回滚影响哪些内容、不会替你恢复什么。',notes:[
    '服务端预演：kubectl -n training rollout undo deployment/catalog-api --to-revision=12 --dry-run=server。它仍访问 API、需要相应权限，但不持久化这次变更，更不会验证新 Pod 的真实启动。',
    '经授权后才写入：kubectl -n training rollout undo deployment/catalog-api --to-revision=12。不带 --to-revision 默认回到上一可回退的修订，不代表一定是 12。已暂停的 Deployment 不能直接回滚，应先按变更流程处理暂停状态。',
    '回到旧 Pod 模板不是还原整个命名空间。数据库、PVC 内容、独立 ConfigMap 的当前内容以及 Deployment 副本数不会随之恢复。GitOps 管理时还要与声明源协调，防止控制器再把模板改回去。',
  ],sources:[command('undo'),command('history'),deployment],questions:[
    {id:'explicit-target',kind:'command',stem:'当前为 revision 15，上一修订为 14。发布人已核准恢复 12，且 history 确认保留了 12 的模板。现在要提交这次变更，选哪条？',choices:[
      ['kubectl -n training rollout undo deployment/catalog-api','会尝试上一可回退的修订，本题不能把 14 当作 12。'],['kubectl -n training rollout undo deployment/catalog-api --to-revision=12','undo 提交模板回滚；--to-revision 明确目标为 12。它不是完成通知。'],['kubectl -n training rollout history deployment/catalog-api --revision=12','只读历史，不会改变期望模板。'],['kubectl -n training rollout undo deployment/catalog-api --to-revision=12 --dry-run=server','服务端预演不持久化；不能作为已经提交回滚的证据。'],
    ],answer:1},
    {id:'what-rolled-back',kind:'output',stem:'看到这条返回时，最准确的交接描述是什么？',evidence:'模拟输出：deployment.apps/catalog-api rolled back\n另有独立数据库迁移与 ConfigMap 变更记录。',choices:[
      ['数据库也已自动撤销迁移','数据库迁移不属于 Deployment 的 Pod 模板。'],['ConfigMap 内的旧数据和原副本数一定也恢复了','模板可以引用 ConfigMap，但这不是该独立对象内容或扩缩容历史的备份。'],['应用已经恢复可用，跳过后续验证','undo 返回时控制器可能仍在替换副本；还要观察 rollout 并验证业务。'],['已提交恢复旧模板的操作；数据库、配置兼容性和业务恢复要分别确认','这里没有针对数据库或配置的恢复证据，也未观察到 rollout 完成。'],
    ],answer:3},
    {id:'revision-after-undo',kind:'case',stem:'发布前最新修订是 15，目标模板来自 12。没有并发发布，控制器已完成这次回滚并将当前修订记为 16。接下来要盯住这一次回滚，应固定哪个号？',choices:[
      ['固定 16，因为这是承载本次回滚结果的当前修订','旧模板再次成为新的 rollout；先核对模板及实际新号，再用 status --revision=16。'],['固定 12，因为它被写在 undo 命令里','12 用于选择历史模板，不等于本次 rollout 的新号。'],['固定 15，因为它是变更前的最新版本','这是被替换前的版本，不能标识当前 rollout。'],['固定镜像标签中的数字','镜像版本不能代替 Deployment revision。'],
    ],answer:0},
  ]},
  {id:'rollout-wait',title:'最多等五分钟：提前成功、超时、进度失败怎么分',goal:'把客户端等待上限、控制器进度期限和业务验收分成三件事。',notes:[
    'kubectl -n training rollout status deployment/catalog-api --timeout=5m 的五分钟是 watch 的上限。当前代数已被观测，更新/可用副本计数达到要求、状态计数无待替换旧副本时即报告成功；这不是逐个终止 Pod 的进程退出回执，不会等满五分钟。',
    'Ready 不总等于 Available：如设置 minReadySeconds，新 Pod 就绪后必须持续满足就绪条件才会计入可用。控制器报告完成也不能代替业务路径的冒烟验证。',
    '客户端等待超时：以非零码结束，本身不会取消更新或自动回滚。控制器的 ProgressDeadlineExceeded 是另一种失败信号；看 describe、条件、RS/Pod 和事件再决定下一步。',
    'status 默认跟随最新 rollout；若并发发布需要盯住某次，用 --revision=<实际新号>。被更新的修订替代时，固定版本的等待不会悄悄把另一版的成功算成本次成功。',
  ],sources:[command('status'),deployment],questions:[
    {id:'early-complete',kind:'case',stem:'--timeout=5m 已开始观察。第 20 秒这个 Deployment 已符合全部完成条件，且没有另一发布介入，命令会怎样？',choices:[
      ['仍要等满 300 秒才算成功','上限不是延迟或最小观察时间。'],['第 20 秒自动回滚到上一个版本','status 是观察操作，不会提交回滚。'],['观察到完成即返回成功','题中已满足完成条件，不用再等余下 4 分 40 秒。'],['等到所有业务接口都验证通过才返回','kubectl 不知道你的业务验收用例。'],
    ],answer:2},
    {id:'client-timeout',kind:'output',stem:'工单只记录了这两行，没有控制器条件或业务探测。此时最合适的下一步？',evidence:'$ kubectl -n training rollout status deployment/catalog-api --timeout=5m\nerror: timed out waiting for the condition',choices:[
      ['记录客户端等待超时，重新只读核对 Deployment、RS、Pod 与事件','超时不等于滚动更新已停止；先确认当前状态、版本与阻塞点。'],['判定集群已自动撤销回滚','客户端等待不会撤销之前的 undo 写入。'],['立刻重复提交同一个 undo','第一次写入可能仍在收敛；未经核实不应再发变更。'],['断言控制器已经报 ProgressDeadlineExceeded','命令自己的 5m 和控制器的 progressDeadlineSeconds 独立，需读取条件验证。'],
    ],answer:0},
    {id:'ready-not-available',kind:'output',stem:'第 20 秒只看到三条新 Pod 均为 Ready，Deployment 状态如下；现在能签收发布成功吗？',evidence:'期望副本=3；updatedReplicas=3；availableReplicas=2\nminReadySeconds=30；另有旧 RS 的一个非终止副本仍计入 status.replicas',choices:[
      ['能，只要 kubectl get pods 的 READY 数都是 1/1','还需检查可用副本数和旧副本的收敛情况。'],['不能。等待新副本达到可用条件、旧副本计数收敛，再核对业务','Ready 只是一个条件，题中有新副本尚不可用且还有旧副本。'],['不能，必须人为把 --timeout 再改长一次','只要原 watch 还在就可继续观察；改超时不是就绪条件。'],['能，updatedReplicas=3 就说明所有请求都是成功的','模板版本、可用性和业务请求成功率不能划等号。'],
    ],answer:1},
  ]},
  {id:'rollout-controls', title:'区别重启、暂停、继续和回滚', goal:'能根据发布意图选对 restart、pause、resume 或 undo，知道哪些动作会改变集群。',notes:[
    'rollout restart 触发受管理 Pod 滚动替换，不选择历史模板，也不保证所有 Pod 一起重启。pause/resume 在本课指 Deployment，不是暂停容器进程。',
    '暂停后可由发布人先核对/积累模板变更，再经授权 resume；resume 是恢复 rollout，不是回到旧修订。若有 GitOps、HPA 或另一发布系统，先明确谁负责模板和规模。',
  ],sources:[command('restart'),command('pause'),command('resume'),deployment],questions:[
    {id:'replace-not-revert',kind:'command',stem:'镜像及模板的应用配置不需恢复；维护窗口内已获批准，希望未暂停的 Deployment 逐步重建 Pod。哪条命令匹配？',choices:[
      ['kubectl -n training rollout resume deployment/catalog-api','取消暂停；它不是主动滚动重启动作。'],['kubectl -n training rollout pause deployment/catalog-api','暂停推进新 rollout，并不按计划替换 Pod。'],['kubectl -n training rollout undo deployment/catalog-api','回滚选择旧模板，不是保持当前应用配置的重启。'],['kubectl -n training rollout restart deployment/catalog-api','触发滚动重启；随后用 status 观察是否按期望完成。'],
    ],answer:3},
    {id:'resume-paused',kind:'output',stem:'维护者已经核准暂停期间积累的两项模板改动，要求让控制器继续发布这些改动，而不是撤销它们。该选哪项？',evidence:'模拟摘录：Deployment.spec.paused: true\n两项模板改动已记录在变更单并已核对。',choices:[
      ['rollout history','列出历史，不改变 paused 状态。'],['rollout undo --to-revision=12','这不是继续当前改动；暂停的 Deployment 也不能直接用 undo 回滚。'],['rollout resume','恢复该 Deployment 的 rollout，使控制器可推进已核准的目标模板。'],['rollout status --watch=false','只返回当下的观察，不让暂停的 rollout 恢复。'],
    ],answer:2},
    {id:'gitops',kind:'case',stem:'生产由 GitOps 自动对齐。同事在应急窗口有权临时回滚，但声明仓库仍指向故障镜像。除了核对回滚结果，还应协调什么？',choices:[
      ['只要终端出现 rolled back，声明源不再起作用','声明式调谐可能再次把集群改回仓库期望。'],['按团队流程核实并同步发布源的期望版本，避免自动调谐覆盖应急修复','现场变更、持久声明和业务验收需要保持一致，留下变更与确认记录。'],['通过调整 Service 的 port 把 Deployment 固定在 revision 12','端口不负责模板版本选择。'],['用 kubectl top 证明镜像版本不会被改回','资源指标不是配置一致性的证据。'],
    ],answer:1},
  ]},
];
