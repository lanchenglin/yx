import type { Lesson } from "../types.js";

export const serviceNodeSkew: Lesson = {
  id: "service-node-skew",
  title: "只有一个节点上的 Pod 访问不了新 Service：是规则满了吗？",
  goal: "以正常节点作对照，区分 Service 期望、节点收到更新、内核规则写入和连接转发。能指出现场已证实的故障层，也能说清根因何时仍未知。",
  notes: [
    "合成演练以 Kubernetes v1.27.16、Linux、标准 kube-proxy 的 iptables 模式为背景，不代表实际故障就是这一版。上游在 v1.35 弃用的是 IPVS 代理模式，不会反向改变旧集群的模式，也不能据此诊断某次故障。v1.28 起 iptables 模式减少了未变化 Service/端点的重复更新，性能判断应以实际版本为准。",
    "先区分源和目的：出问题的是客户端 Pod 所在节点，还是某个目标后端？以下比较均为已授权的既有脱敏记录：同一客户端配置与权限、相同时间窗、相同地址族与协议，无 hostNetwork、旁车或亲和差异；除单独说明，internalTrafficPolicy=Cluster，只有一个正常后端。比较的是新 TCP 连接而不是连接池里的旧请求。",
    "依次核对：① Service 的 UID、ClusterIP、port/protocol 与全部合格 EndpointSlice；② 每个源节点当时运行的代理实例与 list/watch 是否追上；③ 同机、同网络命名空间、同一 iptables 后端视图中的目标入口、端点映射及最近写入结果；④ 新连接与后端请求结果。API 对象存在不是节点编程成功回执。",
    "“规则满”要拆开：规则多可能增加同步耗时；CPU 节流或其他写入者争用 xtables 锁可能延后提交；restore 报错说明该轮失败；conntrack 表满是连接跟踪容量问题，通常妨碍新流而非阻止 Service 对象下发。没有通用的“达到 N 条 iptables 规则就满”的判据。",
    "只比较现有观测，不造流量压测、不刷新防火墙或清空连接跟踪表。采不到日志/指标不记为零；只在同一代理实例与同一计数周期内比较增量，保留首次失败和恢复时刻。",
  ],
  sources: [
    {
      label: "Kubernetes · 调试 Service：先核对 DNS、端口、后端和代理",
      url: "https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/",
    },
    {
      label:
        "Kubernetes v1.27.16 · iptables proxier：本地缓存同步、restore 失败和同步时间",
      url: "https://github.com/kubernetes/kubernetes/blob/v1.27.16/pkg/proxy/iptables/proxier.go",
    },
    {
      label: "Kubernetes v1.35 · 各代理模式、iptables 同步开销和流量策略",
      url: "https://v1-35.docs.kubernetes.io/docs/reference/networking/virtual-ips/",
    },
    {
      label: "Kubernetes · Service 内部流量策略",
      url: "https://kubernetes.io/docs/concepts/services-networking/service-traffic-policy/",
    },
    {
      label: "Linux 内核 · nf_conntrack_count 与 nf_conntrack_max",
      url: "https://docs.kernel.org/networking/nf_conntrack-sysctl.html",
    },
    {
      label: "iptables(8) · xtables 锁及等待选项的含义",
      url: "https://man7.org/linux/man-pages/man8/iptables.8.html",
    },
  ],
  questions: [
    {
      id: "source-or-backend",
      kind: "output",
      stem: "刚新增一个 ClusterIP Service。下面两组调用有什么共同的差异，最值得沿哪条线继续？",
      evidence:
        "同一分钟；目标为同一 VIP:80/TCP，唯一后端在 C；客户端模板、标签、策略相同。\n客户端所在节点 A：新连接成功；所在节点 B：新连接超时。\nB 的 kubelet 仍报告 Ready。",
      choices: [
        [
          "源节点 B 的访问路径值得优先核对，Ready 不能证明它已同步这条 Service",
          "对照差异是客户端所在节点；还需核对 B 上的代理、策略和网络，不能直接判定哪张表满。",
        ],
        [
          "目标节点 C 一定没有监听",
          "A 通过同一 Service 到同一后端可用，不支持“目标始终不监听”。",
        ],
        [
          "调度器写漏了 B 的 iptables",
          "调度器负责 Pod 绑定；节点 Service 转发通常由该节点 kube-proxy 或替代实现编程。",
        ],
        [
          "既然 B 为 Ready，就已经排除 B 的网络问题",
          "Node Ready 不是逐 Service、逐连接的健康探测。",
        ],
      ],
      answer: 0,
    },
    {
      id: "matrix",
      kind: "output",
      stem: "同一服务、同一后端、无策略差异时，下面这个对照最能缩小哪段范围？",
      evidence:
        "已核准的健康检查回执，均为新 TCP 连接：\n来源     服务名解析       VIP:80      后端 C 的 PodIP:8080\nA       VIP 一致         成功        成功\nB       VIP 一致         超时        成功",
      choices: [
        [
          "只查 CoreDNS，解析一致就必是 DNS 缓存问题",
          "直接用数字 VIP 仍失败，DNS 不是解释这两条观测差异的必要环节。",
        ],
        [
          "先归因于整个 B 到 C 的 Pod 网络断了",
          "已知后端 IP 和端口从 B 可达，这条直接路径没有整体中断。",
        ],
        [
          "优先查 B 上从服务入口到合格后端的映射及连接状态",
          "绕开 VIP 的已知后端路径可用。仍要核对本地规则、策略和 conntrack，不能把“直连成功”当成 kube-proxy 根因已证实。",
        ],
        [
          "已证明 VIP 路径中的 SNAT、网络策略和转发都没问题",
          "直连 PodIP 与经 VIP 的路径未必相同，直连不能证实被跳过的环节。",
        ],
      ],
      answer: 2,
    },
    {
      id: "policy-lookalike",
      kind: "case",
      stem: "另一份交接中，同一个 ClusterIP 只在 B 不通，但 internalTrafficPolicy=Local，只有 A 上有就绪端点，B 没有任何本地端点。如何判定？",
      choices: [
        [
          "B 必须回退到 A 的端点，做不到就是漏同步",
          "Local 对集群内这类流量是候选范围限制，不是优先本地再选远端。",
        ],
        [
          "这是该策略可预期的结果，不能据此报同步故障",
          "先核对本地合格端点；没有本地端点时，其他节点能访问和 B 不能访问可以同时成立。",
        ],
        [
          "只需查看 externalTrafficPolicy",
          "题目是从集群内客户端到 ClusterIP，应核对内部流量策略。",
        ],
        [
          "应认定 Service 在 B 没有被创建",
          "Service 是集群 API 对象；节点有无可选端点与对象存在是两回事。",
        ],
      ],
      answer: 1,
    },
    {
      id: "new-service-vs-changed-backend",
      kind: "output",
      stem: "“没加载最新 Service”可能指入口缺失，也可能指后端过时。下面属于哪一种？",
      evidence:
        "同一 Service UID、VIP、端口、协议未变；期望后端从 P-old 换为 P-new，全部切片已核对。\nA 的有效映射：VIP → P-new；B 的有效映射：VIP → P-old。两端都确认正查看该实例实际使用的规则视图。",
      choices: [
        [
          "B 完全没有这条 Service 的入口",
          "B 明明有匹配这个 VIP 的入口；不对的是其后端目标。",
        ],
        [
          "一定是 DNS 名称没有重新解析",
          "题中 VIP 没变，差异出在 VIP 后端选择上。",
        ],
        [
          "发现 P-old 的名字就证明正在把所有请求送过去",
          "需核对从实际入口可达的端点映射，孤立残留链名不是证据。",
        ],
        [
          "B 已有该 Service，但节点实际后端映射落后于当前 EndpointSlice",
          "这是观察到的具体偏差；尚未说明是 watch、积压还是写入失败。",
        ],
      ],
      answer: 3,
    },
    {
      id: "receive-vs-program",
      kind: "output",
      stem: "根据这条时间线，哪一段已经有失败证据？",
      evidence:
        "合成并按同一 UID/节点/时窗关联：\n14:00 API 中出现新 Service 和就绪端点；14:00:03 A 已生成匹配入口。\n14:00:04 B 的代理调试记录已处理该对象的缓存更新；14:00:05 B 的本轮 iptables-restore 报错；\n14:00:06 B 的匹配入口仍缺失。错误的具体原因未留存。",
      choices: [
        [
          "B 已观察到变更，但至少这轮写内核规则失败；需要保留具体错误再分原因",
          "不同证据分别覆盖“收到”和“应用”。没有 errno 或资源趋势，不能从 restore 报错推导规则容量已满。",
        ],
        ["B 一定从未收到过这次 API 更新", "与已确认的 B 本地缓存记录冲突。"],
        [
          "全局 Service 创建失败",
          "API 与 A 的状态均已确认；这是节点差异而非全局对象缺失。",
        ],
        [
          "失败必然由 conntrack 容量上限引起",
          "连接跟踪容量和 iptables 规则写入是不同环节。",
        ],
      ],
      answer: 0,
    },
    {
      id: "informer-not-current",
      kind: "output",
      stem: "如果没有上一题的缓存证据，反而出现下列记录，哪条假设应靠前？",
      evidence:
        "B 的当前 kube-proxy 实例：EndpointSlice watch 中断，后续重新列举一直报错；\n故障发生前的旧服务可用。同期 A 已观察到本次后端更新，B 未见恢复同步的证据。",
      choices: [
        [
          "watch 断开过一次，就等于永远丢了变更",
          "watch 可重连并重新列举；要看是否成功重新同步。",
        ],
        [
          "旧服务还能用，说明 B 的 API 缓存必然是最新的",
          "已编程的旧规则可继续工作，不证明增量更新已到达。",
        ],
        [
          "先查 B 上该实例到 API 的连接/授权与重新列举是否恢复，再核对本地写入",
          "此处有输入层异常，但仍不能推断 B 上所有规则都失效。",
        ],
        [
          "必须先按 iptables 规则数推算后端列表",
          "规则规模不能补回缺失的 API 观测。",
        ],
      ],
      answer: 2,
    },
    {
      id: "slow-vs-rejected",
      kind: "output",
      stem: "旧版 iptables 节点 B 的同步很慢。现有数据能支持哪句话？",
      evidence:
        "同一窗口模拟记录：A、B 均已收到更新。A 很快完成；B 在 Service/端点频繁变化时同步耗时升高，\n代理 cgroup 的 CPU 节流计数也增加。B 稍后成功应用；没有明确写入失败或内核报错。",
      choices: [
        [
          "看到 CPU 节流就证明内核规则容量到顶",
          "CPU 时间短缺与内核不接受更多规则是不同的假设。",
        ],
        [
          "观测支持收敛延迟，与变更量和 CPU 压力相关；不证明规则满或 CPU 是唯一原因",
          "可用更新到生效的时间差、同步耗时分布、代理资源和其他写入者进一步区分。",
        ],
        [
          "A 快证明 B 也应具有相同 CPU 预算和后台负载",
          "两台节点的工作负载、配额、实现及规则集合可能不同。",
        ],
        [
          "把所有 HTTP 延迟都计入规则同步耗时",
          "HTTP 总耗时还包括转发和应用处理；不是编程耗时。",
        ],
      ],
      answer: 1,
    },
    {
      id: "lock-vs-memory",
      kind: "case",
      stem: "B 的脱敏诊断明确指向等待 xtables 锁超时；已确认另一个受管网络组件同窗也在写规则。应怎样交接，而不误改现场？",
      choices: [
        [
          "锁文件存在本身就证明它已损坏",
          "锁文件路径存在不等于当前锁的持有状态，也不证明损坏。",
        ],
        [
          "是 NAT 规则达到固定最大条数的标准报错",
          "这里的错误描述写入者争用，不能直接解释成规则数硬上限。",
        ],
        [
          "可以立即排除其他所有问题",
          "只解释该次提交未及时获得锁，还要观察后续同步及实际转发。",
        ],
        [
          "记录锁等待、相关写入者和失败/重试时间；等确认成功提交后复核目标映射",
          "若报的是内存分配失败，应转查对应节点内存与内核日志；两种错误不能混报。",
        ],
      ],
      answer: 3,
    },
    {
      id: "conntrack-counterexample",
      kind: "output",
      stem: "这是同样“仅 B 不通”的另一个场景。为什么应把连接跟踪压力放在漏同步之前？",
      evidence:
        "B 的目标 VIP→后端映射已与 API 对齐。故障时 B 的 nf_conntrack_count 接近本节点 nf_conntrack_max；\n内核同窗报告 nf_conntrack: table full, dropping packet，多个已知服务的新连接也受影响。已有连接部分正常。",
      choices: [
        [
          "内核明确报告的是连接跟踪表丢包，不是 iptables 规则表写满",
          "结合正确的映射与多个新连接失败，这个假设更有证据；不能据此声称已逐包证明每个失败请求的原因。",
        ],
        [
          "每条 iptables 规则占一个 conntrack 槽位，两者数量应相等",
          "一个是匹配/转发规则，一个是被跟踪的流，单位不能互换。",
        ],
        [
          "只要 count 接近 max，不看丢包记录也可认定任何时段都满",
          "相近采样是压力线索，不是持续丢包或指定请求失败的充分证据。",
        ],
        [
          "有旧连接正常，所以一定不是连接跟踪问题",
          "为新流分配条目与沿用已有状态不是一回事。",
        ],
      ],
      answer: 0,
    },
    {
      id: "closure",
      kind: "case",
      stem: "故障缓解后要验收修复。哪份交接既能证实 B 已恢复，又不会把未知根因写成定论？",
      choices: [
        [
          "把客户端改调度到 A 后能用，即签收 B 已永久恢复",
          "只能说明绕开 B 后恢复，不能证明 B 的规则已更新。",
        ],
        [
          "查到 B 有一次最近成功同步的时间戳就结束",
          "成功时间是实例级线索；还要核对具体 Service 的映射与实际新连接。",
        ],
        [
          "记录 B 的成功同步、目标入口与当前端点一致，并从仍位于 B 的同类客户端用新连接验证；对照 A、保留原始失败窗口",
          "能把程序状态与用户路径闭环；若当时仅证明写入失败，不擅自补写“规则满”，也不以迁移 IPVS 代替归因。",
        ],
        [
          "只有复用的旧长连接恢复就算新 Service 生效",
          "旧连接可能沿用已有映射，不能作为新连接的选择证据。",
        ],
      ],
      answer: 2,
    },
  ],
};
