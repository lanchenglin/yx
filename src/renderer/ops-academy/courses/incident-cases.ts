import type { Lesson } from '../types.js';

// Original exercises, inspired by incident themes, not transcriptions of third-party runbooks.
export const incidentCases: Lesson[] = [
  {
    id:'fd-exhaustion', title:'进程还在，为什么打不开文件或新连接？',
    goal:'把目标进程的描述符上限、打开的描述符和系统级指标区分开；先证实耗尽，再调查是否泄漏。',
    notes:['文件、套接字和管道都可能占用文件描述符。交互 Shell 的 ulimit 不能证明已运行服务继承了同样的值。','单次计数高不是泄漏证据；同一进程在相近负载下持续增长，才值得按文件类型和生命周期调查。'],
    sources:[{label:'Linux · getrlimit(2)，RLIMIT_NOFILE',url:'https://man7.org/linux/man-pages/man2/getrlimit.2.html'},{label:'Linux · proc_pid_fd(5)',url:'https://man7.org/linux/man-pages/man5/proc_pid_fd.5.html'}],
    questions:[
      {id:'which-limit',kind:'output',stem:'同一台练习机，下面哪些数据应当配对检查？',evidence:'应用进程 2401：open() → EMFILE\n登录 Shell：ulimit -n → 65536\n/proc/2401/limits：Max open files 1024 4096',choices:[['Shell 的 65536 与主机 CPU 数','Shell 不是报错进程，CPU 也不是描述符计数。'],['进程 2401 的软限制与该进程当时打开的描述符','EMFILE 指向单进程限制；结合该进程的实际使用量，而非别的进程的配置。'],['4096 与目录中文件总数','硬限制不是当前软限制，目录文件数也不是该进程打开的 FD 数。'],['只数该进程的普通磁盘文件','这会漏掉 socket、pipe 等描述符。']],answer:1},
      {id:'trend',kind:'case',stem:'高峰时记录到 FD 数从 100 上升到 800。怎样区分正常并发和可能的泄漏？',choices:[['一次高值就是泄漏','高峰时有更多合法连接也会升高。'],['只看进程是否活着','进程能活着但无法接受新连接。'],['只看磁盘是否有空余','磁盘容量不能解释 FD 生命周期。'],['按相同负载比较窗口，并观察业务回落后哪类 FD 仍持续增加','对齐负载、进程身份和时间，才有针对性的后续调查方向。']],answer:3},
    ],
  },
  {
    id:'timer-chain',title:'定时任务“没跑”：区分触发、执行和交付',goal:'从预期触发时间追踪服务实例与业务结果，避免把没看到文件等同于调度器没触发。',
    notes:['本关假设明确采用 systemd timer，非应用内定时器或 CronJob。timer 的最近触发时间与服务的退出状态是两类证据。','统一时区、启动轮次、任务 ID 与观察窗口；任务进程返回 0 也不必然证明目标系统已收到结果。'],
    sources:[{label:'systemd.timer：计时器与被激活的单元',url:'https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html'},{label:'systemctl：list-timers 与 show',url:'https://www.freedesktop.org/software/systemd/man/latest/systemctl.html'}],
    questions:[
      {id:'last-trigger',kind:'command',stem:'想区分“计时器尚未触发”和“已触发但服务失败”。先读哪组材料？',choices:[['systemctl list-timers --all 与目标 service 同时段的 journal','先查计时器 LAST/ACTIVATES，再对照被激活服务的执行记录。'],['仅检查结果目录是否空','目录空只是末端现象，两种情况都可能如此。'],['只看主机平均负载','负载与某个任务是否被激活不是一回事。'],['查另一台机器同名任务的 NEXT','不同主机、时区或实例没有直接对应关系。']],answer:0},
      {id:'delivery',kind:'output',stem:'这份证据将故障范围缩到了哪里？',evidence:'08:00:00 mirror.timer 触发 mirror.service\n08:00:01 服务记录 job=sample-06 开始\n08:00:02 业务日志：目标端拒收，退出码 1',choices:[['计时器没有触发','记录显示已经触发。'],['已经正常交付','业务拒收和非零退出不能作为交付成功。'],['触发和进程启动已证实，应跟进该次交付失败','用 job ID 与目标端获准查看的脱敏记录核对，不要重复提交同一任务。'],['下一次定时任务一定也会失败','一次失败不构成对未来的保证。']],answer:2},
    ],
  },
  {
    id:'swap-window',title:'Swap 使用量高，是正在频繁换页吗？',goal:'区分已占用的交换空间、当前换入换出速率和应用是否真的受阻。',
    notes:['静态占用是存量；vmstat 后续间隔行中的 si/so 是这段时间的流量指标，不用第一行的启动以来统计代替间隔采样。','对齐应用延迟、MemAvailable、PSI 和换页变化；只看一个指标不能证明内存瓶颈。'],
    sources:[{label:'procps-ng · vmstat(8)',url:'https://man7.org/linux/man-pages/man8/vmstat.8.html'},{label:'Linux 内核 · PSI',url:'https://docs.kernel.org/accounting/psi.html'}],
    questions:[
      {id:'stock-flow',kind:'output',stem:'以下是同机同一分钟的节选。哪句话可以写入交接单？',evidence:'Swap 使用 900 MiB / 1 GiB；MemAvailable 4 GiB\nvmstat 1 后续五行：si=0，so=0',choices:[['此刻一定在大量换入换出','观测间隔里 si/so 没显示这种现象。'],['机器从未用过 swap','已占用的交换空间直接否定了它。'],['应用一定没有任何延迟','没有业务延迟证据，CPU/I/O 等原因也未排除。'],['已有较多交换空间被占，但该窗口未见明显换页流量','要判断是否影响业务，还需同时间窗的压力与延迟。']],answer:3},
      {id:'which-window',kind:'case',stem:'只知道昨晚延迟升高，只有今天早上的 free 快照。下一步最有价值的是？',choices:[['用今天的快照证明昨晚 OOM','不同时间的静态值不支持这个结论。'],['找告警时段的换页速率、压力和请求延迟曲线再对照','证据需要落在同一窗口，并区分相关性和因果。'],['把已用 swap 与业务成功率视作一个数','两个量单位、对象都不同。'],['只记录总物理内存大小作为根因','容量背景不足以证明当时的压力。']],answer:1},
    ],
  },
  {
    id:'cpu-quota',title:'节点 CPU 空闲，容器为何仍在等待 CPU？',goal:'将节点平均利用率与 cgroup 的 CPU 配额分开，读懂 throttling 累计计数的区间变化。',
    notes:['本关限定 Linux cgroup v2。cpu.max 为 quota period，max 表示没有本层配额上限；还可能受祖先层级约束。','nr_throttled 与 throttled_usec 是累计值，单点绝对值不能证明当前变慢。与同容器时段内的增量、请求尾延迟交叉核实。'],
    sources:[{label:'Linux 内核 · cgroup v2 CPU 接口',url:'https://docs.kernel.org/admin-guide/cgroup-v2.html'},{label:'Kubernetes · 容器资源管理',url:'https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/'}],
    questions:[
      {id:'quota-vs-node',kind:'output',stem:'假设观测为同一 cgroup、无重建。以下读数最有力地支持哪个判断？',evidence:'主机 CPU 平均忙碌 25%；容器 cpu.max 为 50000 100000\n同一分钟前后：cpu.stat 的 nr_throttled 由 100 变成 175',choices:[['容器本层受约半个 CPU 的时间配额限制，期间节流计数增加','主机总量有余并不能抵消这个配额；要进一步关联应用延迟。'],['容器被绑定在固定编号的一半 CPU 上','配额限制的是周期 CPU 时间，不指定核编号。'],['可以确定每个请求慢了 75 毫秒','计数差不是请求时延或耗时单位。'],['节点肯定已经满载','节点总体忙碌与局部配额是不同口径。']],answer:0},
      {id:'counter-baseline',kind:'case',stem:'刚看到 nr_throttled=80000，但没有上一份采样。对“当前限流很重”如何处理？',choices:[['取绝对值直接除以每秒请求数','没有采样起止，无法确定当前节流速率。'],['容器没有重启就可确诊所有延迟都由限制造成','没有重启也不能建立因果。'],['记录时间与容器身份，再观察增量及同时间窗延迟','先建立基线，再看增长速度和影响范围。'],['requests 与 limits 总是相同，只读 requests 即可','CPU 请求和限制用途不同，数值也可能不同。']],answer:2},
    ],
  },
  {
    id:'oom-evidence',title:'看到退出码 137，能否断言是 OOM？',goal:'用容器的上一次终止原因、进程退出码和资源证据分开判断。',
    notes:['137 常见于进程被 SIGKILL 后的退出表示，但仅凭这个数字不能断言由 OOM 触发。','内核/cgroup OOM 终止容器，与 JVM 抛出 Java 堆 OutOfMemoryError 不是同一层结论；语言堆只占进程内存的一部分。'],
    sources:[{label:'Kubernetes · 设置容器内存并观察 OOMKilled',url:'https://kubernetes.io/docs/tasks/configure-pod-container/assign-memory-resource/'},{label:'Kubernetes · 容器状态与重启',url:'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/'}],
    questions:[
      {id:'code-or-reason',kind:'output',stem:'记录 A 只有 exitCode，记录 B 还有 reason。哪句归因最严谨？',evidence:'A：lastState.terminated.exitCode=137\nB：lastState.terminated.exitCode=137, reason=OOMKilled',choices:[['两例均已证明 Java 堆耗尽','两者都没有给出 JVM 堆证据。'],['B 有容器 OOM 终止的直接线索，A 的原因仍未确定','退出码本身不指出杀进程的来源，容器与应用内存需分层分析。'],['A 一定是健康探针失败','这里没有探针事件。'],['B 说明节点的所有 Pod 同时 OOM','单个容器记录不能外推为整个节点。']],answer:1},
      {id:'previous-container',kind:'case',stem:'进程重启后已恢复，应如何保留证据并制定下一步？',choices:[['只查新实例当前的内存就能重建旧峰值','当前快照不能代表重启前。'],['只把 limits 调高，不再区分对象','调整资源属于变更，而且没有回答内存增长来自哪里。'],['直接把所有失败归于节点驱逐','驱逐需看 Pod 状态、事件和节点压力等不同证据。'],['对齐上一次终止时间、容器资源限额、当时的用量和可读的上一实例日志','这能建立针对具体容器和具体时段的调查链，日志不一定保留完整。']],answer:3},
    ],
  },
  {
    id:'gateway-status',title:'发布后 404 或 502，如何区分路由与后端？',goal:'比较请求的 Host/path、路由控制器、所选后端与应用记录，不用一个 HTTP 码猜唯一原因。',
    notes:['404 可能来自入口默认处理、应用或其他代理；502 描述代理从上游收到无效响应，并不等同于 OOM。','滚动期间需核对新旧 Pod 的 Ready/终止时刻、EndpointSlice 条件、网关请求与连接记录是否属于同一请求和时间窗。'],
    sources:[{label:'Kubernetes · Ingress 路由',url:'https://kubernetes.io/docs/concepts/services-networking/ingress/'},{label:'Kubernetes · Pod 终止流程',url:'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/'},{label:'NGINX · upstream 响应状态与计时变量',url:'https://nginx.org/en/docs/http/ngx_http_upstream_module.html'}],
    questions:[
      {id:'route-vs-app',kind:'output',stem:'入口记录显示的实际请求和规则如下，仅根据这些字段优先检查什么？',evidence:'配置规则：host=guide.example.invalid；path=/notes，Prefix\n测试请求：Host=guide.example.invalid；path=/note，响应 404',choices:[['数据库复制延迟','没有证据表明请求进入了数据库。'],['先判断证书过期','已有 HTTP 响应，不能凭这条记录得出 TLS 失败。'],['先核对路径是否命中规则，再看默认后端或应用日志','/note 与 /notes 不匹配；尚不能确定这次 404 一定来自哪一个处理器。'],['扩大后端副本数即可修正访问路径','扩容不会改变匹配规则。']],answer:2},
      {id:'intermittent',kind:'case',stem:'一分钟内只有少量 502，恰逢后端滚动替换。要区分连接交接与应用自身错误，应先收集哪组信息？',choices:[['同一时间窗的网关 upstream 状态/地址、后端日志、端点就绪/终止变化','对齐请求和实例，才能判断失败是否集中在下线中的后端。'],['一小时后一次健康探测成功','无法还原发布时那批请求。'],['一个 Pod 的 Ready=True 就排除后端问题','单一对象、单一时刻不代表全部请求。'],['只看 HTTP 502 字样就断定是 OOMKilled','需要相应容器的终止记录，且 502 有多种原因。']],answer:0},
    ],
  },
  {
    id:'creating-pod',title:'Pod 停在 ContainerCreating：网络还是挂载？',goal:'用同一 Pod 的事件区分卷挂载失败和 sandbox 网络建立失败，而不是看到 Waiting 就归因镜像。',
    notes:['ContainerCreating 是呈现给操作者的等待信息，不是根因。先读目标命名空间、对象 UID、容器与事件的准确时间。','Node Ready 不是每个 IP 池、每次卷挂载和每个工作负载都可用的证明。多个并发错误也可能同现。'],
    sources:[{label:'Kubernetes · 调试 Pod',url:'https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/'},{label:'Kubernetes · 持久卷与声明',url:'https://kubernetes.io/docs/concepts/storage/persistent-volumes/'}],
    questions:[
      {id:'event-boundary',kind:'output',stem:'只根据下列事件，优先把调查落在哪一层？',evidence:'Pod/lamp-7：Warning FailedMount\n提示：引用的名为 fixture-settings 的 ConfigMap 不存在\nNode 条件：Ready=True',choices:[['认定容器镜像损坏','事件直接指出的是挂载所需的对象，不是拉取镜像失败。'],['更换集群 DNS 记录','DNS 不负责为 Pod 创建缺失的 ConfigMap。'],['宣告节点断连','Ready=True 与已定位到的失败含义不同。'],['核对该 Pod 在本命名空间引用的 ConfigMap 名称及是否存在','查对期望配置与当前对象；不能拿节点 Ready 代替卷准备成功。']],answer:3},
      {id:'ip-allocation',kind:'case',stem:'另一 Pod 的事件明确为 FailedCreatePodSandBox，网络插件报当前 IP 池无可用地址；同节点其他老 Pod 正常。哪项最合适？',choices:[['直接判定所有节点网络都不可用','已有工作负载能通信与新 IP 无法分配并不矛盾。'],['按该插件的只读资料核对 IP 分配与池容量，记录影响的新 Pod 范围','关注新 sandbox 分配阶段，不改动存量 Pod 或擅自清理地址。'],['先分析应用启动日志','新容器可能尚未启动，没有应用日志并不意外。'],['把现象解释成 PVC 容量不足','题中事件在网络分配阶段，未给出卷容量证据。']],answer:1},
    ],
  },
];
