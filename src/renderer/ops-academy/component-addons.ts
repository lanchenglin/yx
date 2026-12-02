import type { Lesson } from './types.js';

export const componentAddons: Lesson[] = [
  { id:'ingress-controller', title:'Ingress 写好了，谁把路由规则变成请求转发？', goal:'Ingress 是描述 HTTP(S) 路由意图的 API 对象；匹配的 Ingress Controller 读取规则并按具体实现协调代理或负载均衡器。创建一个 Ingress 本身不等于已经有代理提供服务。',
    notes:['产生实际流量的是数据面，不是 API Server 代转每次网页请求。Controller 也可能与代理一起运行，具体实现不必相同。','控制器类别、路由匹配、后端 Service 及其 EndpointSlice 是不同的检查点；没有 LoadBalancer 地址不能在所有实现中一概判错。'],
    sources:[{label:'Kubernetes · Ingress Controllers',url:'https://kubernetes.io/docs/concepts/services-networking/ingress-controllers/'},{label:'Kubernetes · Ingress 与路由规则',url:'https://kubernetes.io/docs/concepts/services-networking/ingress/'}], questions:[
      {id:'object-without-controller',kind:'case',stem:'教学集群能创建 Ingress，但已确认没有处理该 IngressClass 的控制器。哪一项解释正确？',choices:[['API Server 会自动代替代理处理网页请求','它保存并提供 API 对象，不代替入口数据面。'],['缺少负责把这份路由配置落实到代理或负载均衡器的实现','Ingress 对象可存在，但没有匹配控制器时意图不会因此自动生效。'],['CoreDNS 应把每个 HTTP 路径改写到 Pod IP','名称解析不负责按 HTTP 路径选择后端。'],['scheduler 会把路径绑定到一个节点','调度器决定 Pod 启动在哪个节点，不接管 Ingress 规则。']],answer:1},
      {id:'which-layer',kind:'output',stem:'一份规则节选如下。要理解 /docs 请求匹配后先指向哪个 Kubernetes 后端对象，应读哪个字段？',evidence:'host: learn.example.invalid\npath: /docs, pathType: Prefix\nbackend.service.name: manual\nbackend.service.port.number: 80',choices:[['host','规定匹配的主机名，不是后端服务名称。'],['pathType','规定路径匹配语义，不是转发目标。'],['port.number: 80 足以确定具体 Pod','这是后端服务端口，仅凭 80 不能识别实际 Pod。'],['backend.service.name 和 backend.service.port','规则引用 Service manual 的 80 端口；实际到达哪个端点由实现及后端状态决定。']],answer:3},
    ]},
  { id:'metrics-server',title:'kubectl top 的数字从哪里来？',goal:'Metrics Server 从 kubelet 收集近期 CPU、内存等资源指标，通过聚合 API 对外提供 metrics.k8s.io，供 kubectl top 或资源指标型 HPA 等消费者使用。',
    notes:['Metrics Server 是常见可选组件，不等于 Prometheus，也不是长期趋势或日志数据库。','Deployment/Pod 对象读取成功但 metrics.k8s.io 暂不可用，并不能证明整个集群或应用都不可用。'],
    sources:[{label:'Kubernetes · Resource metrics pipeline',url:'https://kubernetes.io/docs/tasks/debug/debug-cluster/resource-metrics-pipeline/'}], questions:[
      {id:'data-path',kind:'case',stem:'在已部署标准资源指标管道的教学集群中，哪条数据流最符合 kubectl top 的用途？',choices:[['kubelet 暴露资源读数 → Metrics Server 汇总 → 通过聚合 API 供客户端读取','各节点的数据与集群统一的资源指标入口之间由 Metrics Server 衔接。'],['CoreDNS 汇总 CPU → 输出 DNS 记录','CoreDNS 负责名称解析，不维护 CPU 资源指标 API。'],['CSI 收集应用日志 → top 显示日志行数','CSI 是存储接口，top 也不用于统计日志行数。'],['etcd 保存全部历史采样 → top 回放任意月份','资源指标管道不是长期指标归档。']],answer:0},
      {id:'statistics-window',kind:'output',stem:'这些查询来自同一个授权会话。下一步应该先划清哪条边界？',evidence:'kubectl get pod demo -n lab → Running\nkubectl top pod demo -n lab → Metrics API not available',choices:[['Pod 肯定没有 CPU 使用量','没有可用 API 是缺少观测，不是数值等于零。'],['etcd 的所有键都不可读','一次 Pod 请求能返回，且这里报的是指标 API 问题。'],['普通对象 API 与资源指标 API 不是同一个观测路径','先核对该集群是否提供资源指标 API、其 APIService 状态等，不能仅凭这一行指认故障组件。'],['应用一定发生了内存溢出','结果中没有内存终止原因或资源读数。']],answer:2},
    ]},
  { id:'cloud-controller',title:'云负载均衡由谁对接，裸机为什么不同？',goal:'cloud-controller-manager（CCM）把云厂商相关控制逻辑与 Kubernetes 核心控制逻辑分开。根据云实现，它可通过云 API 协调节点、路由、Service 负载均衡器等。它不是每个集群的必装项。',
    notes:['Service type=LoadBalancer 是诉求；需要支持的控制器与基础设施来满足。裸机也可使用专用负载均衡实现，不必假设存在公有云 CCM。','控制器调谐外部资源，不是每个客户端数据包的代理；也不能由 Service 类型推断已经分配了地址。'],
    sources:[{label:'Kubernetes · Cloud Controller Manager',url:'https://kubernetes.io/docs/concepts/architecture/cloud-controller/'}],questions:[
      {id:'provider-loop',kind:'case',stem:'在明确使用云服务控制器的架构里，Service 期望一个云负载均衡器。哪个组件负责与云提供方 API 协调这类资源？',choices:[['kubelet','负责节点上的 Pod 生命周期，不是云负载均衡控制循环。'],['CoreDNS','发布域名解析结果，不去云端创建负载均衡器。'],['容器运行时','创建容器、处理镜像等，不调谐云基础设施。'],['CCM 中相应的云服务控制器','按 Service 的期望状态与云提供方交互，具体支持与行为取决于集成。']],answer:3},
      {id:'bare-metal',kind:'case',stem:'一个裸机教学集群没有 CCM。只根据这条信息，哪项结论最准确？',choices:[['kube-apiserver 无法启动','CCM 是可选云集成，并非所有集群都依赖它启动 API Server。'],['应先查该环境约定的外部负载均衡实现，不能单凭无 CCM 判定集群故障','裸机可有专门实现，也可没有外部负载均衡能力。'],['所有 ClusterIP 都不可用','内部服务转发与云端负载均衡调谐不是同一个职责。'],['运行中的 Pod 一定无法挂载卷','存储挂载有独立驱动和节点路径，不能从没有 CCM 推出此结论。']],answer:1},
    ]},
];
