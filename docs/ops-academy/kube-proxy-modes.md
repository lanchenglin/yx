# kube-proxy：iptables 与 IPVS，值班时怎么分？

[进入两种模式对比小关](http://127.0.0.1:43123/?course=components#lesson-components-proxy-iptables-ipvs) · [从证据识别节点实际模式](http://127.0.0.1:43123/?course=components#lesson-components-proxy-mode-evidence)。以下讨论 **Linux 节点、标准 kube-proxy、普通 ClusterIP Service、TCP 新连接**；不套用到 Headless Service、ExternalName、Windows 或替代 kube-proxy 的数据面。

**共同任务：** API Server 提供 Service 和 EndpointSlice 等对象；每个节点上的 kube-proxy 观察变化，配置本节点的内核转发路径。业务请求不必经过 kube-proxy 进程或 API Server 来“挑一次后端”。CoreDNS 解决名字，CNI 解决 Pod 联网，Service 代理解决如何把虚拟入口交给合适端点，这三件事不要混在一起。

| 值班问题 | iptables 模式 | IPVS 模式 |
| --- | --- | --- |
| 入口和后端怎样表示？ | kube-proxy 写入 Netfilter/iptables 规则，Service 入口、端点选择及目的地址转换由链和规则表达。 | IPVS 内核子系统维护虚拟服务（例如 VIP、端口、协议）和实际后端（real server）；kube-proxy 配置这些表，也使用 iptables 等辅助机制处理部分流量路径。 |
| 怎样选后端？ | 默认无会话亲和、未受本地性等策略限制时，通常通过概率规则给候选端点分流；不是严格轮询，也不是每个包重新抽签。 | 使用 IPVS 调度器，如 `rr`（轮询），另有其他算法；可选算法、亲和性及候选端点仍受内核、配置与 Service 策略影响。不是看名字就知道这台机器用了哪种算法。 |
| 为什么曾经大集群会选 IPVS？ | 规则规模、部分路径的匹配成本和更新时延值得观察；新版本对增量更新已有优化。 | 内核表查找和增删后端的方式在某些规模下有优势，但不会让每个应用请求都更快，且与部分 Service 边缘语义存在不匹配。 |
| 哪种证据更有区分度？ | 在**同一节点、同一进程启动周期**，看到实际采用 iptables proxier 的启动日志，并将该 Service 对应的规则与 EndpointSlice 对齐。 | 对齐实际采用 IPVS proxier 的日志、指定虚拟服务及其 real servers，再比对 EndpointSlice。已加载 IPVS 模块、安装了 `ipvsadm` 或看到 `kube-ipvs0` 都不能单独签收。 |
| 哪些现象容易看错？ | `iptables --version` 显示 `nf_tables`，只能说明命令前端使用什么后端，不等于 kube-proxy 已选择原生 `nftables` 模式。 | **看到 iptables 规则不排除 IPVS 模式**。另外，其他组件、历史残留或其他用途也可能留下规则或 IPVS 表项。 |
| 已建连接怎么办？ | 新连接的 NAT 选择与已建立连接的跟踪不是一回事。 | IPVS 也跟踪连接；一次 TCP 建连后，HTTP keep-alive 上的后续请求不必重新选择后端。**两种模式都不负责把存量连接无损搬到新 Pod。** |

**一个具体例子：** 教学 Service `lantern:80/TCP` 的后端为 A、B（端口 8080）。若 A 开始终止、B 仍正常就绪，查看 EndpointSlice 可知道 API 层记录了什么，却不能证明所有节点已经同步，也不能证明网关与 A 的旧连接已经断开。在同一个窗口分别记录「端点条件 → 发生问题的节点 / 实际 proxier → 针对该 Service 的本地数据面 → 新建还是复用连接」。`sessionAffinity: ClientIP`、Local 流量策略、连接池、少量样本都会影响分布；不要用三次请求的结果猜模式或判负载均衡故障。

## 单节点客户端访问新 Service 失败：怎么判断是不是规则没写进去？

[进入 10 道值班题](http://127.0.0.1:43123/?course=components#lesson-components-service-node-skew)。起点只有“从 B 的 Pod 访问失败，其他源节点正常”，**并没有历史日志证明 B 的规则满了**。以下是可并存的假设，不是对某次生产事故的定性。为避免比较失真，假设普通 IPv4 ClusterIP/TCP，比较同命名空间、同标签/身份、同网络策略的客户端，目标端口与请求一致，记录新建连接，不拿复用连接充数。

| 两台源节点的同窗对照 | 哪条判断更有依据 |
| --- | --- |
| B 解析服务名不同，使用实际数字 VIP 却正常 | 查 B 上客户端的 DNS 路径或缓存；不要先归因到 NAT 规则。 |
| A 的 VIP 可用；B 的 VIP 不通，但 B 到同一就绪后端的 **PodIP:targetPort** 可用 | 优先调查 B 的 Service 转发路径。先排除 `internalTrafficPolicy: Local` 且 B 无本地端点等预期行为；直接路径成功不等于已找到根因。若 B 直连也失败，还要考虑 CNI、路由、NetworkPolicy、目标监听及返回路径。 |
| API 中 Service 和就绪端点已存在，B 上该实例的 list/watch 尚未恢复 | 旧规则能继续工作。先确定 B 是否拿到新期望，**查 API 的人能看见**与**B 的代理已看见**不是一回事。 |
| B 已收到更新，匹配入口缺失或仍映射旧后端；同窗同步越来越慢 | 区分「挂起/等待」与「提交失败」。对照变更频率、代理 CPU/节流、最近同步耗时、成功时间。旧版规模可能放大耗时，但规则数本身不是容量告警。 |
| B 已收到更新，写入返回明确错误 | 记录同一代理实例、时间和错误类别。等待 xtables 锁、内存分配失败、规则参数/实现不兼容的调查方向不同；**无原始错误就保留未知**。 |
| 目标映射已对齐，但 B 上多个服务的新连接都异常，同时有 `nf_conntrack: table full, dropping packet` | 这里的 `table full` 说的是**流表**。对照该时间窗的 `nf_conntrack_count`、`nf_conntrack_max`、丢包和新旧流表现。它不是 Service 规则条数上限，也不是 kube-proxy 没接到更新的证明。 |

**给有节点只读观测权限的值班人：** 记录时间窗、源 Pod/节点 UID、目标 Service UID/VIP/端口/协议、全部合格 EndpointSlice 和 node-a/node-b 对照；再由对应维护者核对该节点当前 kube-proxy 的版本/启动记录/同步结果与同一时刻目标 NAT 映射。仅检查单个匹配项及其从入口可达的端点，不收集整机规则或业务数据。若启用该版本的指标，可参考 `kubeproxy_sync_proxy_rules_duration_seconds` 和 `kubeproxy_sync_proxy_rules_last_timestamp_seconds`；后者是该节点最近成功同步的时间线索，不代表**某个** Service 已就绪。指标名称和可用性须按实际二进制核对。

**签收标准：** 不能靠“Pod 挪到 A 就好了”签收 B 已修复。要在原 B 的调用路径验证：当前目标映射正确、B 上同类客户端新连接可用、正常节点仍可用，且记录首次失败/恢复时刻。无证据不重启以销毁现场，不把清表、调大阈值或切换代理模式作为本课答案。

本节依据：[旧版 v1.27.16 iptables proxier 的同步实现](https://github.com/kubernetes/kubernetes/blob/v1.27.16/pkg/proxy/iptables/proxier.go)、[Linux 连接跟踪表定义](https://docs.kernel.org/networking/nf_conntrack-sysctl.html)、[Service 调试指南](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/)。

**版本与选择：** 上游 Kubernetes **v1.35** 将 IPVS 代理模式标记为 *deprecated*，不是在 1.35 已删除，也不是要求在线上当场切换。原生 `nftables` 模式在 **v1.33** 达到稳定；按 v1.35 文档，它要求 Linux 内核 5.13+。功能成熟度不等于集群实际默认值或厂商承诺。新选型先看目标版本、内核、CNI/发行版支持与 Service 行为，再比较规则同步耗时、连接建立、资源开销和实际业务；不在此教学手册中变更模式或写节点规则。

来源：[v1.35 Service 虚拟 IP 和代理模式（固定版本）](https://v1-35.docs.kubernetes.io/docs/reference/networking/virtual-ips/) · [当前上游文档](https://kubernetes.io/docs/reference/networking/virtual-ips/) · [KubeProxyConfiguration](https://kubernetes.io/docs/reference/config-api/kube-proxy-config.v1alpha1/) · [EndpointSlice](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/)。
