// Short bedside references, available before an answer. They explain layers, not quiz answers.
const modeRows = [
  [
    "数据面",
    "Linux Netfilter/iptables 的 Service 与端点规则链。",
    "内核 IPVS 的虚拟服务表与 real servers；也会配合 iptables 等机制。",
  ],
  [
    "选择粒度",
    "对普通 TCP 新连接按候选端点规则分流；无亲和时通常是概率选择。",
    "按 IPVS 调度器给新连接选端点，例如 rr；算法需核实际配置。",
  ],
  [
    "排障证据",
    "核对该节点的实际 proxier 日志，再对齐相关规则、端点和连接时间。",
    "同样先看实际 proxier，再看该 VIP:端口/协议对应的虚拟服务和后端。",
  ],
  [
    "容易误判",
    "iptables 命令报告 nf_tables 后端，不等于 kube-proxy 用原生 nftables 模式。",
    "看到 iptables 规则、已加载 ip_vs 模块或装有 ipvsadm，都不足以单独判定模式。",
  ],
];

export function K8sFieldNotes({ lessonId }: { lessonId: string }) {
  if (lessonId === "proxy-iptables-ipvs")
    return (
      <div
        className="oa-field-table-wrap"
        tabIndex={0}
        role="region"
        aria-label="代理模式速查对照表"
      >
        <table className="oa-field-table">
          <caption>
            Linux Service 节点转发对照 · 普通 ClusterIP / TCP 场景
          </caption>
          <thead>
            <tr>
              <th scope="col">看哪一层</th>
              <th scope="col">iptables 模式</th>
              <th scope="col">IPVS 模式</th>
            </tr>
          </thead>
          <tbody>
            {modeRows.map(([topic, a, b]) => (
              <tr key={topic}>
                <th scope="row">{topic}</th>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (lessonId === "deployment-terminating")
    return (
      <div className="oa-field-check">
        <strong>现场三问</strong>
        <ol>
          <li>
            谁有删除标记？先分清 Deployment、ReplicaSet、具体 Pod UID 或
            namespace。
          </li>
          <li>
            哪一步已发生？分开看 API
            接受、节点停止容器、端点摘除、存储释放和控制器清理。
          </li>
          <li>
            还缺谁的确认？记录最后可信时刻；失联或证据不足时保留未知，不以对象消失代替旧进程已停。
          </li>
        </ol>
      </div>
    );
  return null;
}
