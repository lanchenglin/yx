import type { Lesson } from "../types.js";

export const proxyModes: Lesson[] = [
  {
    id: "proxy-iptables-ipvs",
    title: "iptables 与 IPVS：一条新连接怎样选中后端",
    goal: "给出同一个 ClusterIP:port，能从两种 Linux 数据面的节选找到后端，并说明谁有资格被选、何时才会重新选择。",
    notes: [
      "两种模式的输入相同：kube-proxy 监听 API 中的 Service 和 EndpointSlice，在本节点同步转发状态。Service 给出稳定的 ClusterIP、协议和服务端口；对应 EndpointSlice 给出后端地址、端口和条件。选好后端的是内核，不是 kube-proxy 在用户态逐包中转。",
      "iptables 模式使用 Linux Netfilter 的 NAT 链。新连接的首包按目的地址、协议和端口匹配 Service，再沿该服务的链选端点，最后由端点链做 DNAT（目的地址转换）。不启用亲和性时，典型实现按顺序做概率匹配，最后一个兜底，不是严格轮询。",
      "IPVS 同样在 Linux 内核工作，但以哈希表查找虚拟服务（virtual service），在其 real servers（实际后端）之间调度新连接。rr 是轮询，lc 考虑连接负载；它们不解析 HTTP，也不衡量应用响应时间。",
      "模式名指的是如何实现 Service 转发，不表示节点上只能出现一种设施。IPVS 负责四层选端；需要按条件做源地址转换（SNAT / masquerade）或过滤时，kube-proxy 仍可用 iptables 配合 ipset 匹配地址、协议和端口等集合成员。",
      "先分清入口，再谈均衡：集群内访问 ClusterIP 看 internalTrafficPolicy，外部客户端经 NodePort 等入口看 externalTrafficPolicy。Local 限定为当前节点，不是优先本地、没有就跨节点。ClientIP 亲和性和连接复用都会影响后端分布，但前者可跨多条新连接，后者仍是同一条连接。",
      "区分新旧连接：iptables NAT 通常由 conntrack 记住已建连接的映射；IPVS 也维护自身的连接与后端对应状态。后端列表同步不是 TCP 迁移：旧连接可能继续，也可能因后端退出而断开。以下均为指定 Service 的模拟只读节选，无需连接节点。",
    ],
    sources: [
      {
        label: "Kubernetes v1.35：虚拟 IP、代理模式、流量策略及亲和性",
        url: "https://v1-35.docs.kubernetes.io/docs/reference/networking/virtual-ips/",
      },
      {
        label: "Kubernetes v1.35.0 源码：iptables 端点链的条件概率与最后一项",
        url: "https://github.com/kubernetes/kubernetes/blob/v1.35.0/pkg/proxy/iptables/proxier.go",
      },
      {
        label:
          "Kubernetes 官方历史技术文章（v1.11）：IPVS 虚拟服务、iptables 与 ipset",
        url: "https://kubernetes.io/blog/2018/07/09/ipvs-based-in-cluster-load-balancing-deep-dive/",
      },
    ],
    questions: [
      {
        id: "same-inputs",
        kind: "output",
        stem: "两份交接单分别标注 iptables、IPVS。按这份 API 快照同步完成后，哪一条入口和后端的对应关系在两份单上都应该成立？",
        evidence:
          "Service shift/catalog：clusterIP=10.96.8.20\n  name=web  protocol=TCP  port=80  targetPort=http\nEndpointSlice shift/catalog-a：kubernetes.io/service-name=catalog\n  port name=web  protocol=TCP  port=8080\n  address=10.244.1.7  ready=true（唯一端点）",
        choices: [
          [
            "入口 TCP 10.96.8.20:8080，后端 10.244.1.7:80",
            "8080 是切片已经解析出的后端端口；客户端使用的 Service 端口是 80。",
          ],
          [
            "入口 TCP 10.244.1.7:80，后端 10.96.8.20:8080",
            "10.244.1.7 属于端点；把它写成入口、把 ClusterIP 写成后端，颠倒了对象的角色。",
          ],
          [
            "入口 TCP 10.96.8.20:80，后端 10.244.1.7:8080",
            "两种模式都消费 Service 和对应 EndpointSlice；targetPort 写端口名，不妨碍切片提供数值后端端口。",
          ],
          [
            "iptables 用切片中的 8080，IPVS 的后端端口只能与入口相同",
            "IPVS 的虚拟服务和 real server 各有自己的端口；两者不必相同。",
          ],
        ],
        answer: 2,
      },
      {
        id: "nat-chain",
        kind: "output",
        stem: "节点上这份 NAT 表摘要只保留了 catalog 的路径。一个新 TCP 连接命中这条路径，最后实际改写的是什么？",
        evidence:
          "只读摘要（链名缩写；仅列匹配分支）\nKUBE-SERVICES  dst 10.96.8.20  tcp dpt:80   → KUBE-SVC-CAT\nKUBE-SVC-CAT   已选中的端点分支             → KUBE-SEP-A\nKUBE-SEP-A     DNAT                        to:10.244.1.7:8080",
        choices: [
          [
            "目的从 10.96.8.20:80 变成 10.244.1.7:8080",
            "入口链按 Service 匹配，服务链选择端点，端点链的 DNAT 把目的地址和端口改为后端。",
          ],
          [
            "源变为 10.244.1.7:8080，目的仍是 ClusterIP",
            "源地址转换是 SNAT；题中端点分支明确写的是 DNAT。",
          ],
          [
            "Service 的 clusterIP 字段被改为 10.244.1.7",
            "NAT 改的是经过节点的数据包，不会据此改写 API 对象。",
          ],
          [
            "目的先变为 kube-proxy 的监听端口，再由它拨号到 8080",
            "节选显示内核规则直接指向端点；没有一个用户态逐连接转接的监听端口。",
          ],
        ],
        answer: 0,
      },
      {
        id: "conditional-probability",
        kind: "output",
        stem: "三个端点均可用、无亲和性。每条规则的概率是以“已经走到这一行”为条件。大量独立新连接中，预计有多少会选到乙？",
        evidence:
          "iptables 服务链（语义摘要）\n第一行：以 1/3 的概率选甲；未命中则继续\n第二行：以 1/2 的概率选乙；未命中则继续\n末行：选丙",
        choices: [
          [
            "约 1/2；第二行已经给出了乙的比例",
            "1/2 的分母是走到第二行的连接，不是所有新连接。",
          ],
          [
            "约 1/6；把前两行的命中概率相乘",
            "走到乙需要第一行未命中；1/3 是选中甲的概率，不是跳过甲的概率。",
          ],
          [
            "每连续三个连接，第二个必选乙",
            "随机匹配没有轮询游标；小样本可以连续多次选中同一后端。",
          ],
          [
            "约 1/3；先跳过甲，再在余下连接中选一半",
            "到达乙的概率是 2/3，再乘 1/2 得 1/3。末行虽无概率条件，丙在总体中也约占 1/3。",
          ],
        ],
        answer: 3,
      },
      {
        id: "virtual-real-scheduler",
        kind: "output",
        stem: "交接单想解释为什么两台后端的每秒 HTTP 请求数不等。下面这个 IPVS 节选实际能说明什么？",
        evidence:
          "该 Service 的 IPVS 表（节选）\nProt LocalAddress:Port  Scheduler\nTCP  10.96.8.20:80      rr\n  -> RemoteAddress:Port    Forward   Weight\n  -> 10.244.1.7:8080       Masq      1\n  -> 10.244.2.9:8080       Masq      1\nService：sessionAffinity=None；两端点均可选",
        choices: [
          [
            "两项权重相同，说明用的是最少连接 lc",
            "算法看虚拟服务行的 Scheduler，不由相同权重推出；这里是 rr。",
          ],
          [
            "TCP 虚拟服务用 rr 在两个 real servers 间轮选新连接",
            "10.96.8.20:80 是虚拟入口；箭头行是后端。一条长连接能承载很多请求，所以轮询连接不能保证 HTTP 请求数相等。",
          ],
          [
            "两个 Masq 表示有两个虚拟服务，各自只有一个后端",
            "Masq 是后端行的转发方式；这两行都隶属于同一个 TCP 虚拟服务。",
          ],
          [
            "rr 会把一条 TCP 连接里的后续 HTTP 请求交替送给两端",
            "IPVS 在传输层调度，不会拆开同一条 TCP 连接里的应用请求。",
          ],
        ],
        answer: 1,
      },
      {
        id: "auxiliary-ipset",
        kind: "case",
        stem: "一名后端 Pod 经 Service 访问时，可能恰好被选回自身（hairpin）。同一节点的两份状态看似来自两种模式，应该怎样解释？",
        evidence:
          "当前实例启动日志：Using ipvs Proxier\nIPVS：TCP 10.96.8.20:80，后端含该 Pod\n同一 Service 的回环路径摘要：iptables 的 masquerade 规则引用 ipset KUBE-LOOP-BACK",
        choices: [
          [
            "IPVS 选后端，回环流量的源地址转换可由 iptables 匹配集合后处理",
            "IPVS 的虚拟服务表与配套 NAT 规则分工不同；在同一节点同时看到这两类状态并不矛盾。",
          ],
          [
            "ipset 用来决定 rr 顺序，IPVS 表只保存连接计数",
            "集合用作规则的匹配条件；调度器及其 real servers 在虚拟服务表里。",
          ],
          [
            "出现 KUBE-LOOP-BACK 就表明该实例已切换为 iptables 模式",
            "这类配套集合在 IPVS 实现中也会出现；不能凭它推翻当前启动日志和虚拟服务证据。",
          ],
          [
            "集合中有该服务的记录，说明访问它的所有流量都要改源地址",
            "规则还有回环流量的匹配条件；成员存在不等于每条访问都命中。",
          ],
        ],
        answer: 0,
      },
      {
        id: "local-is-scope",
        kind: "case",
        stem: "node-a 上的普通客户端 Pod 发起到 ClusterIP 的新连接。已知该 Service 在 node-a 没有任何端点，快照已同步。按哪条策略解释？",
        evidence:
          "Service（NodePort 类型，亦有 ClusterIP）\n  internalTrafficPolicy: Local\n  externalTrafficPolicy: Cluster\nEndpointSlice 汇总：仅 node-b 上有端点，ready=true，未终止",
        choices: [
          [
            "按 externalTrafficPolicy: Cluster，选择 node-b",
            "Service 的类型不能代替入口判断；这次访问的是 ClusterIP，不是外部客户端经 NodePort 进入。",
          ],
          [
            "优先 node-a；本地为空时仍可按 rr 选 node-b",
            "Local 是候选范围的硬限制，不是可回退的偏好；调度器不能扩大范围。",
          ],
          [
            "按 internalTrafficPolicy: Local，本节点没有可选端点",
            "内部 ClusterIP 流量受内部策略约束。这里明确没有任何本地端点，远端 ready 不能补位。",
          ],
          [
            "本地候选为空，因此所有节点的客户端都没有可选端点",
            "本地是相对发起访问的节点而言；node-b 的本地集合与 node-a 不同。",
          ],
        ],
        answer: 2,
      },
      {
        id: "affinity-scope",
        kind: "output",
        stem: "以下是不同源端口的三条新连接，不是连接复用。它们都到了甲，哪一项与配置最吻合？",
        evidence:
          "Service：sessionAffinity=ClientIP，timeoutSeconds=600\n同一节点、同一入口；代理所见的客户端 IP 相同\n09:00:01、09:00:10、09:00:22 新建 TCP 连接均选甲；甲乙始终合格",
        choices: [
          [
            "可据此确认三条记录属于同一条 TCP 连接",
            "源端口不同且已标明是新建；不能拿旧连接的跟踪记录解释这三次建连。",
          ],
          [
            "足以确认算法已改为 IPVS 的源地址哈希 sh",
            "Service 的 ClientIP 亲和性就能解释这种分布；观察到黏性不能反推出 IPVS 或某个调度器。",
          ],
          [
            "该客户端以后总会选甲，甲退出也不会变",
            "亲和记录有超时，后端还必须可选；它并非客户端到 Pod 的永久绑定。",
          ],
          [
            "在亲和有效期内，相同客户端 IP 的新连接可继续选到甲",
            "这里的键是代理所见的客户端 IP，不是源端口或登录用户。后端持续合格，时间也未越过 600 秒。",
          ],
        ],
        answer: 3,
      },
      {
        id: "established-flow",
        kind: "case",
        stem: "在已完成同步的节点上，新连接只剩乙可选。业务却看到旧连接还在与甲交换数据。怎样写交接结论？",
        evidence:
          "10:10 TCP 连接 C1 建立到甲\n10:12 甲退出该 Service 新连接候选，但进程尚存\n10:13 同一条 C1 仍有响应；新建 C2 到乙",
        choices: [
          [
            "C1 还能收到响应，足以证明该节点未同步",
            "旧连接有独立的连接状态；它不像新连接那样重新查询此时的候选集合。",
          ],
          [
            "C1 可沿用既有映射；C2 反映新选择，甲退出后 C1 能否保持另论",
            "iptables 的 conntrack 映射或 IPVS 的连接状态都能解释新旧流不同。若甲停止服务，C1 仍可能中断。",
          ],
          [
            "C1 必须已无缝迁移到乙，只是日志仍显示甲",
            "普通四层 Service 转发不把一个已建立 TCP 会话的后端状态搬到另一台服务器。",
          ],
          [
            "只要 C1 未关闭，所有其他客户端的新连接也会继续选甲",
            "连接跟踪的对象是流，而不是所有访问这个 ClusterIP 的客户端。",
          ],
        ],
        answer: 1,
      },
    ],
  },
  {
    id: "proxy-mode-evidence",
    title: "值班交接：怎样证明运行模式与影响范围",
    goal: "能把配置意图、当前实例日志、目标 Service 的内核状态分开核对，并用版本和实测指标审查迁移建议。",
    notes: [
      "先写清节点、实例启动批次、kube-proxy 版本和采样时间。配置中的 mode 是意图，当前实例的 proxier 日志说明它选择了什么；再找同一时窗、同一 ClusterIP / 协议 / 端口的 NAT 路径或 IPVS 虚拟服务与 real servers。配置、运行模式和转发是否成功是三个不同问题。",
      "用同命名空间且带目标 Service 名称标签的所有 EndpointSlice 建立期望清单；对齐地址族、端口名、协议、就绪条件与流量策略。再与受影响节点的表项比较。单个切片、另一节点的日志或未注明时间的空表不足以证明端点丢失。",
      "区分三种口径：规则同步耗时是 kube-proxy 写入节点状态的耗时；新连接首包延迟才含此次选端成本；复用连接上的请求延迟还受后端应用影响。规则多是观察线索，不是瓶颈证明。自 v1.28 起，上游 iptables 模式减少了未变化 Service / EndpointSlice 的重复更新。",
      "版本线：历史上 IPVS 模式在 v1.11 达到 GA；上游原生 nftables 模式在 v1.33 达到 GA；v1.35 将 kube-proxy 的 IPVS 模式标为 deprecated，并非当版移除 Linux IPVS 或强制切换。上游指出 IPVS 与 Service API 的某些边缘语义不匹配，建议评估 nftables；仍要按实际集群版本、内核和网络插件的支持范围判断。",
      "iptables-nft 是保留 iptables 接口、使用 nf_tables 内核后端的兼容前端，不是 kube-proxy 的原生 nftables 模式。工具的版本行不能给 kube-proxy 定模式；GA 也不等于升级后现有节点自动改用它。以下仅使用已授权的模拟配置、日志和目标 Service 的状态节选。",
    ],
    sources: [
      {
        label: "Kubernetes v1.33 归档：nftables 代理模式为 stable",
        url: "https://v1-33.docs.kubernetes.io/docs/reference/networking/virtual-ips/#proxy-mode-nftables",
      },
      {
        label: "Kubernetes v1.35 归档：IPVS 代理模式为 deprecated 及其原因",
        url: "https://v1-35.docs.kubernetes.io/docs/reference/networking/virtual-ips/#proxy-mode-ipvs",
      },
      {
        label: "Kubernetes 当前参考：代理模式、iptables 同步优化与兼容差异",
        url: "https://kubernetes.io/docs/reference/networking/virtual-ips/",
      },
      {
        label: "Kubernetes KEP-3866：原生 nftables 与 iptables 兼容前端",
        url: "https://github.com/kubernetes/enhancements/tree/master/keps/sig-network/3866-nftables-proxy",
      },
    ],
    questions: [
      {
        id: "intent-vs-instance",
        kind: "output",
        stem: "交接时有人说“配置已经改了，这台节点现在肯定是 iptables”。仅凭给定材料，最有把握的记录是哪条？",
        evidence:
          "node-a，kube-proxy v1.35；10:20 采样\n09:40 本次启动日志：Using ipvs Proxier\n10:15 配置仓库期望值：mode: iptables；该实例此后未重启\n10:20 目标表项：TCP 10.96.8.20:80 rr，real server 10.244.1.7:8080",
        choices: [
          [
            "10:15 的配置时间较新，应覆盖 09:40 的启动记录",
            "仓库更新时间说明期望何时变化，不说明运行进程何时采用了新配置。",
          ],
          [
            "本实例证据支持 IPVS；仓库中的 iptables 是另一项配置意图",
            "同一运行实例的模式日志有目标虚拟服务表项印证，没有该实例改用 iptables 的证据。",
          ],
          [
            "两个模式在此节点各负责一半新连接",
            "两种不同来源的记录不会自动构成分流机制；这里没有任何按比例分流的证据。",
          ],
          [
            "整个集群都仍在用 IPVS，因为所有节点监听同一个 Service",
            "共享 API 输入不等于每个节点版本、配置和已同步的状态相同。",
          ],
        ],
        answer: 1,
      },
      {
        id: "frontend-not-mode",
        kind: "output",
        stem: "两个节点的软件包清单完全相同。要给它们分别填写 kube-proxy 的运行模式，应该怎样读这三行？",
        evidence:
          "两节点的 iptables 版本行：iptables v1.8.x (nf_tables)\nnode-a 当前实例启动日志：Using iptables Proxier\nnode-b 当前实例启动日志：Using nftables Proxier",
        choices: [
          [
            "两台都是原生 nftables，因为版本行包含 nf_tables",
            "括号说明 iptables 工具使用哪个内核后端，不能替代 kube-proxy 的模式证据。",
          ],
          [
            "两台都是 iptables，因为都有 iptables 工具",
            "安装或保留一个工具不表示当前进程正用它实现 Service 转发。",
          ],
          [
            "node-a 是 IPVS，node-b 是 nftables，因为只有 IPVS 会借助 iptables",
            "iptables 模式本身也使用 iptables 接口；node-a 的启动记录明确标注了该模式。",
          ],
          [
            "node-a 是 iptables，node-b 是原生 nftables；工具版本行不矛盾",
            "节点可安装同一兼容前端，却用不同的 proxier。识别当前实例以各自启动日志为依据。",
          ],
        ],
        answer: 3,
      },
      {
        id: "slice-to-real-servers",
        kind: "output",
        stem: "有人认为 .29 是 IPVS 中残留的第三方地址，理由是第一个切片里只有 .17。以下哪条交接结论经得起这份快照核对？",
        evidence:
          "10:20 node-a；shift/catalog，TCP 10.96.8.20:80；内部策略 Cluster，无拓扑提示\n该服务全部 IPv4 EndpointSlice（端口 web/TCP 8080；均 ready，未终止）：\n  catalog-a   10.244.1.17\n  catalog-b   10.244.2.29\n同一入口的 IPVS real servers：10.244.1.17:8080、10.244.2.29:8080，权重均为 1",
        choices: [
          [
            "合并两份切片后与节点后端一致；这仍不是应用响应成功的证据",
            "同一 Service 可跨多个切片。按同地址族、协议和端口核对后，.29 有对应端点；成员匹配只验证了这一层。",
          ],
          [
            "只以按名称排序的首个切片为准，.29 确实残留",
            "切片名称顺序不是优先级；忽略其余同服务切片会制造不存在的差异。",
          ],
          [
            "后端表漏了 10.96.8.20:80，应有三个 real servers",
            "这个地址是虚拟服务入口，不是第三个实际后端，不能与切片端点相加。",
          ],
          [
            "表中两个后端端口都是 8080，说明漏同步了 Service 的 80",
            "80 属于虚拟服务，8080 属于后端；两者分别与各自的 API 字段一致。",
          ],
        ],
        answer: 0,
      },
      {
        id: "nat-counter-units",
        kind: "case",
        stem: "业务有 300 笔成功请求，值班人却没看到目标端点 DNAT 规则的计数增长。哪项解释能同时容纳这两条记录？",
        evidence:
          "node-a / iptables，窗口 10:20–10:21；同一规则，期间未替换\n客户端记录：复用 10:19 已建的同一条 TCP 连接，完成 300 笔 HTTP 请求\n该端点 DNAT 规则的包计数增量：0",
        choices: [
          [
            "规则增量是零，所以这些请求都没有到达后端",
            "NAT 规则计数并不是后端的请求日志；旧流上的数据不需要为每笔请求执行首次 NAT 匹配。",
          ],
          [
            "规则应当增加 300，只是每个请求的返回包抵消了去程计数",
            "包计数不按请求与响应做加减；这个解释也混淆了包和应用请求。",
          ],
          [
            "连接在窗口前已经选端，后续沿用 conntrack 映射",
            "映射建立时才需要沿 NAT 链选端。窗口内没有新建这条连接，规则计数不等于 HTTP 请求计数。",
          ],
          [
            "这证明 kube-proxy 用的是原生 nftables 而不是 iptables",
            "零增量可由旧连接解释，单个计数变化不能识别运行模式。",
          ],
        ],
        answer: 2,
      },
      {
        id: "missing-evidence",
        kind: "case",
        stem: "告警只出现在 node-b 上。能否从这份材料区分“节点没同步该 Service”和“这个节点没有运行 IPVS 模式”？",
        evidence:
          "node-a 当前实例：Using ipvs Proxier\nnode-b 的交接附件：目标 Service 的 IPVS 表项列为空；采集时间及采集是否成功未记录\nAPI 快照：该 Service 的 ClusterIP 与一个 ready 端点均存在",
        choices: [
          [
            "可以；node-a 的启动模式足以确定 node-b 的运行模式",
            "node-a 的日志不能绑定到出问题的 node-b 进程；不同节点可处在不同发布批次。",
          ],
          [
            "不能；需 node-b 当前实例日志、成功且有时间的目标入口状态，再与同窗 API 对照",
            "先明确模式及采样是否有效，再判断本应存在的哪类表项是否缺失。空白附件本身不能区分两种情况。",
          ],
          [
            "可以；空白列等同于一次成功采样，已证实漏同步",
            "未记录采集是否成功，也未标明时窗，不能把缺失的观测当作观测到缺失。",
          ],
          [
            "可以；API 中已有 ready 端点，说明 node-b 的数据面健康",
            "API 是期望状态，不能证明该节点已写入规则，更不能代替端到端的业务结果。",
          ],
        ],
        answer: 1,
      },
      {
        id: "upstream-timeline",
        kind: "output",
        stem: "历史手册把 IPVS 标作 GA，新文档却写 deprecated。用下列上游时间线给存量节点做注释，哪条准确？",
        evidence:
          "v1.11 发布资料：IPVS-based in-cluster load balancing 达到 GA\nv1.33 归档：nftables proxy mode [stable]\nv1.35 归档：IPVS proxy mode [deprecated]",
        choices: [
          [
            "v1.33 的 GA 表示升级到该版本后已有节点一律自动改用 nftables",
            "GA 表示该模式的成熟度，不是自动改变节点配置的迁移事件。",
          ],
          [
            "v1.35 弃用的是整个 Linux IPVS 内核模块，该版已无法存在 IPVS 表项",
            "上游标记的对象是 kube-proxy 的 IPVS 模式；弃用不等于当版删除，更不等于移除内核模块。",
          ],
          [
            "v1.11 的 GA 表示 IPVS 在之后所有 Kubernetes 版本中都应是首选",
            "历史 GA 不构成永久推荐；上游后来指出 IPVS 与 Service API 有些边缘行为难以匹配。",
          ],
          [
            "三个标记对应不同版本或模式；记录现网版本和实际模式，再按对应文档评估",
            "IPVS 曾达 GA，后在 v1.35 被弃用；v1.33 GA 的是原生 nftables。上游建议以 nftables 替代 IPVS，并不证明存量节点已经切换。",
          ],
        ],
        answer: 3,
      },
      {
        id: "rule-count-verdict",
        kind: "case",
        stem: "周报据此建议“规则多就必须迁到 IPVS，它总更快”。要判断是否真是代理造成超时，哪项证据最有区分度？",
        evidence:
          "node-a / v1.35 iptables：目标 Service 所在节点有较多规则\n14:00–14:05：该服务 HTTP p99 上升；现有汇总未区分新建与复用连接\n同窗内有 EndpointSlice 更新，也有后端处理耗时上升",
        choices: [
          [
            "对齐变更到节点生效的时间、规则同步耗时、新连接建连延迟、复用请求及后端处理耗时",
            "把同步、建连和应用处理分开后，才能看慢在哪一段。较早的 IPVS 规模优势不能代替现网实测；v1.28 起 iptables 同步已有优化。",
          ],
          [
            "只比较 IPVS 表中行数和 iptables 规则数，行数较少的一方就更快",
            "虚拟服务、实际后端和 NAT 规则不是同一种计量单位；数量不能换算成用户延迟。",
          ],
          [
            "把端点发生变化的时刻当作所有节点完成同步的时刻，只测应用总耗时",
            "API 变化与各节点生效之间正是可能的延迟来源；合并时间点会掩盖同步问题。",
          ],
          [
            "沿用 v1.11 的大集群基准，不必区分本次请求是否复用了连接",
            "基准的版本、规模和负载可能不同；旧连接不重复付出新连接选端的同一成本，也要考虑 v1.35 的弃用状态和替代方案兼容性。",
          ],
        ],
        answer: 0,
      },
    ],
  },
];
