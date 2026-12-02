import type { Course } from '../types.js';

const docs = 'https://zookeeper.apache.org/doc/r3.9.4';
const guide = `${docs}/zookeeperProgrammers.html`;
const cli = { label: 'Apache ZooKeeper 3.9.4：zkCli 命令与输出示例', url: `${docs}/zookeeperCLI.html` };

export default {
  id: 'zookeeper', title: 'ZooKeeper：读懂节点、会话与多数派',
  intro: '这是独立的 ZooKeeper 3.9 教学服务，不是 Kafka 的管理入口。场景全部虚构：已授权的本机会话只观察 /academy 下的无敏感数据样本及成员配置。下文是 zkCli 提示符内的命令与模拟输出，不连接真实服务。',
  lessons: [
    {
      id: 'zk-paths', title: '同一路径，三个不同问题',
      goal: '按工单需要，在直接子节点名、节点数据和状态字段三者中选对一种。',
      notes: [
        'znode 用以 / 开头的绝对路径命名。一个普通持久节点可以既有自己的数据，又有子节点；父节点的数据不是子节点内容的拼接。',
        'ls path 列直接子节点名，不递归读值；get path 读该节点自身的数据；stat path 读状态而不显示数据正文。需要值和状态才用 get -s。权限看具体节点的 ACL，不能由父节点的权限推导子节点的权限。',
      ],
      sources: [cli, { label: 'Apache ZooKeeper：数据模型与 znode', url: `${guide}#ch_zkDataModel` }],
      questions: [
        {
          id: 'zk-list-children', kind: 'command', stem: '工单只要 /academy/services 下的直接子节点名，不需要后代或节点正文。在本机教学 zkCli 中选哪条？',
          choices: [
            ['get /academy/services', '它读 services 自身的数据，不列孩子。'],
            ['stat /academy/services', 'numChildren 能给数量，却没有每个直接子节点的名字。'],
            ['ls /academy/services', '返回这一层的子节点名，不取任何子节点的数据正文。'],
            ['ls -R /academy/services', '-R 会递归列后代路径，比工单需要的范围大。'],
          ], answer: 2,
        },
        {
          id: 'zk-path-output', kind: 'output', stem: '怎样把这两次读取写成一条不越界的结论？',
          evidence: '模拟 zkCli 输出\nls /academy/services\n[reader, writer]\nget /academy/services/reader\nblue',
          choices: [
            ['reader 和 writer 是直接子节点，blue 是 reader 节点的值', '第一条查询列名字；第二条查询用完整路径取出其中一个节点自己的数据。'],
            ['blue 是 reader 的直接子节点', 'blue 来自 get；要判断 reader 有哪些孩子，应看对 reader 的 ls。'],
            ['writer 的节点值也是 blue', '第二条只读了 reader，兄弟节点的值互不决定。'],
            ['reader 对应的进程此刻能处理请求', '能读到一个 znode 和它的值，不等于对应用做过可用性检查。'],
          ], answer: 0,
        },
        {
          id: 'zk-scope-stat', kind: 'case', stem: '值班员要记录 reader 的数据长度、版本和孩子数，但不应把正文带到交接单。最合适的是？',
          evidence: '模拟授权单：允许查看 /academy/services/reader 元数据，不要求读取其正文。',
          choices: [
            ['用 get -s 一起抄下正文和状态', '虽然带有所需字段，但也会显示此次交接不需要的正文。'],
            ['用 ls /academy/services，取列表长度', '统计出来的是父节点有几个孩子，不是 reader 的数据长度、版本或孩子数。'],
            ['用 version 记录返回的数字', 'version 报告本地 CLI 软件版本，与节点内容及子节点数无关。'],
            ['用 stat /academy/services/reader，只摘所需字段', 'stat 不输出正文，可分别读取 dataLength、dataVersion 和 numChildren。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'zk-versions', title: '用版本号和 zxid 还原先后',
      goal: '识别数据、子节点列表和 ACL 的版本；把节点内计数与事务顺序分开。',
      notes: [
        'dataVersion 是该节点数据的版本，cversion 是直接子节点列表的变更计数，aclVersion 对应 ACL 版本。numChildren 则是当前直接子节点数；增删过孩子后两者未必相等。',
        'zxid 是 ZooKeeper 事务标识，用于比较同一 ensemble 历史中的变更顺序。cZxid 记创建，mZxid 记最近的数据变更，pZxid 记最近的直接子节点列表变更。zxid 不表示耗时。',
      ],
      sources: [cli, { label: 'Apache ZooKeeper：事务顺序、版本与 Stat 字段', url: `${guide}#sc_zkStatStructure` }],
      questions: [
        {
          id: 'zk-value-version', kind: 'command', stem: '在同一次读取里核对 /academy/mode 的教学标签及对应的数据版本，避免拼接不同时刻的两份样本。选哪条？',
          choices: [
            ['ls -s /academy/mode', '返回的是子节点名与父节点状态，不是 mode 的数据正文。'],
            ['get -s /academy/mode', '-s 让读取该节点数据的同时显示这次读取对应的 Stat，包括 dataVersion。'],
            ['stat /academy/mode', '有 dataVersion 但没有标签值，不能完成这次值与版本的配对。'],
            ['get /academy/mode', '默认只显示数据，不附带版本等状态字段。'],
          ], answer: 1,
        },
        {
          id: 'zk-zxid-order', kind: 'output', stem: '这份状态支持以下哪项判断？',
          evidence: '模拟输出：stat /academy/services（节选）\ncZxid = 0x31\nmZxid = 0x36\npZxid = 0x3a\ncversion = 4\ndataVersion = 2\naclVersion = 0\nnumChildren = 2',
          choices: [
            ['该节点还有 4 个直接子节点', 'cversion 是变更计数；当前数量看 numChildren，本例是 2。'],
            ['ACL 已修改两次', '2 是 dataVersion；aclVersion 在这里为 0。'],
            ['从创建到最后写入经过了 5 毫秒', 'zxid 能排序，但两个 zxid 的差不是时间单位。'],
            ['最近的子节点列表变更晚于最近的数据修改', '同一历史中，pZxid 0x3a 大于 mZxid 0x36，说明这两笔事务的先后。'],
          ], answer: 3,
        },
        {
          id: 'zk-version-conflict', kind: 'case', stem: '同事复盘一次已结束的条件写入。只读值班员应怎样解释冲突？',
          evidence: '模拟交接：/academy/mode 一直是同一节点。旧样本 dataVersion=2；稍后审批程序按预期版本 2 请求改标签，返回 BadVersion；新样本 dataVersion=3、aclVersion=0。',
          choices: [
            ['预期的数据版本已不匹配；重新读取值和版本，由原审批流程处理', '条件写入比较节点的数据版本。BadVersion 说明请求没有按旧条件生效；不应绕过比较。'],
            ['把集群最新 zxid 当成期望数据版本即可', 'zxid 标识事务顺序，不是节点自己的 dataVersion。'],
            ['看到 BadVersion 就说明 ACL 拒绝访问', '这是版本条件不满足的错误，不能当成 NoAuth。'],
            ['把 aclVersion=0 写成交接单上的数据版本', 'ACL 和数据各自维护版本；0 不能替代此刻的数据版本 3。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'zk-session-watch', title: '临时节点随会话，普通 watch 只通知一次',
      goal: '区分断线和会话过期，按节点数据或子节点列表选择 watch，收到通知后重读。',
      notes: [
        '普通临时节点（ephemeral znode）由一个会话持有，不能有子节点。连接短暂中断不等于会话过期；会话关闭或被服务端判定过期后，它持有的临时节点会被删除。',
        'get -w 读数据并登记数据 watch，ls -w 读子节点名并登记子节点 watch。这里讨论普通的一次性 watch，不是持久 watch。事件是重新读取的提示，不含新值，也不能重放每一次中间变化。',
      ],
      sources: [cli, { label: 'Apache ZooKeeper：会话生命周期', url: `${guide}#ch_zkSessions` }, { label: 'Apache ZooKeeper：watch 事件与保证', url: `${guide}#ch_zkWatches` }],
      questions: [
        {
          id: 'zk-child-watch', kind: 'command', stem: '要先取得 /academy/workers 的当前成员名，再在本会话登记一次直接子节点列表变化通知。选哪条？',
          choices: [
            ['get -w /academy/workers', '这是父节点数据的 watch，不会因为只新增一个孩子就报告父节点数据变化。'],
            ['ls /academy/workers', '只取一次名单，没有 -w，不会登记后续通知。'],
            ['stat /academy/workers', '只读状态快照，不返回名字，也没有登记子节点 watch。'],
            ['ls -w /academy/workers', '同一次读取列出直接子节点并设置普通子节点 watch；不创建模拟成员。'],
          ], answer: 3,
        },
        {
          id: 'zk-refresh-watch', kind: 'output', stem: '要继续观察名单，收到这条事件后应该怎样读它？',
          evidence: '模拟 zkCli 会话（已启用 watch 显示）\nls -w /academy/workers\n[a]\nWATCHER::\nWatchedEvent state:SyncConnected type:NodeChildrenChanged path:/academy/workers',
          choices: [
            ['直接断言新增了一个名为 b 的节点', '事件没有给出新增、移除的名字，也没有附上新名单。'],
            ['再用 ls -w 取得当前名单，并登记下一次普通 watch', '原 watch 已触发，这次重读给出当前状态；两次登记之间可能有多次变化。'],
            ['继续等待原 watch 逐一推送所有后续变动', 'ls -w 登记的是一次性 watch，不是持久订阅或审计日志。'],
            ['认定 workers 节点的数据正文被改了', '事件类型是 NodeChildrenChanged，指向子节点列表而非正文。'],
          ], answer: 1,
        },
        {
          id: 'zk-disconnect-not-expire', kind: 'case', stem: '教学调度器有一个普通临时注册节点。根据这段既有记录，怎样解释短暂断线？',
          evidence: '模拟记录：创建者先报告 Disconnected，随后在协商的会话超时前以同一会话重连成功，未报告 Expired。交接人没有观察到节点删除事件。',
          choices: [
            ['TCP 连接一断开，临时注册节点就必定已被删除', '清理依据是会话结束而非单次连接中断；同一会话可以重连。'],
            ['注册节点在就等于工作进程此刻能完成业务', '注册与会话相关；它不验证具体请求是否能被正确处理。'],
            ['没有会话过期的证据；要确认当前注册须再读获准路径', '同一会话重连与临时节点继续存在相容，但不能排除节点因其他原因被移除。'],
            ['换一个普通 CLI 会话即可继承该注册节点', '临时节点的 owner 是创建它的会话，不是同机上任意新开的客户端。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'zk-quorum', title: '把成员配置和在线多数派分开',
      goal: '用成员角色计算普通多数派阈值，并指出单机回应不能证明什么。',
      notes: [
        '普通等权多数派中，N 个有投票权的 participant 需要超过一半能相互通信；observer 不投票。config 返回成员配置，不是当前可用成员清单。',
        'ruok 是受 4lw.commands.whitelist 限制的服务端四字命令，不能假定环境已启用。即使返回 imok，也只说明目标进程在对应端口响应，不证明已加入 quorum。不要为练习放开白名单；zkCli 的 stat path 是节点元数据查询，不是同名四字命令。',
      ],
      sources: [cli, { label: 'Apache ZooKeeper：服务端四字命令及 ruok 的限制', url: `${docs}/zookeeperAdmin.html#sc_4lw` }, { label: 'Apache ZooKeeper：部署与多数派', url: `${docs}/zookeeperAdmin.html` }, { label: 'Apache ZooKeeper：不参与投票的 observer', url: `${docs}/zookeeperObservers.html` }],
      questions: [
        {
          id: 'zk-member-config', kind: 'command', stem: '已有获得授权的教学 zkCli 会话。只读 ensemble 的配置成员及其 participant/observer 角色，用哪个命令？',
          choices: [
            ['config', '它读取 ensemble 成员配置；不需要调用四字命令或重新配置成员。'],
            ['version', '它显示本地 CLI 版本，不显示投票成员。'],
            ['ls /academy/workers', '这里列应用自行注册的 znode，不是 ZooKeeper 服务端成员。'],
            ['stat /academy/services', 'stat path 给出该 znode 的元数据，和哪些服务器参与投票无关。'],
          ], answer: 0,
        },
        {
          id: 'zk-count-voters', kind: 'output', stem: '这是普通、等权、无分组的成员配置。仅据角色，提交事务的多数派最少要多少有投票权的成员？',
          evidence: '模拟输出：zkCli config（成员行节选；同机不同端口）\nserver.1=127.0.0.1:2881:3881:participant;2181\nserver.2=127.0.0.1:2882:3882:participant;2182\nserver.3=127.0.0.1:2883:3883:participant;2183\nserver.4=127.0.0.1:2884:3884:observer;2184',
          choices: [
            ['任意 1 个 participant', '一个投票成员不超过三名投票者的一半。'],
            ['任意 2 个成员，含 observer 也行', 'observer 可服务客户端，但不能用它的回应补上一票。'],
            ['全部 3 个 participant', '三个都在线当然足够，但普通多数派不要求全票。'],
            ['3 个 participant 中至少 2 个，observer 不计票', '票数基数是 3，超过一半的最小整数是 2；配置本身未说明它们都在线。'],
          ], answer: 3,
        },
        {
          id: 'zk-ruok-boundary', kind: 'case', stem: '已知一份监控采样来自允许 ruok 的教学节点，另一节点按环境策略未放行。哪条交接结论最可靠？',
          evidence: '模拟既有记录：节点 1 的响应是 imok；节点 2 拒绝该四字命令，提示 not in the whitelist；没有给出法定多数或领导状态的监控。',
          choices: [
            ['节点 1 回 imok 说明多数派已经提交新事务', 'ruok 不执行事务，也不验证目标参加了 quorum。'],
            ['节点 2 未放行 ruok 就说明它已经离开投票组', '命令白名单与投票角色是两件事；这种拒绝不是离组证据。'],
            ['只记录节点 1 有响应、节点 2 限制了诊断；用已有的授权监控核对 quorum', '两条结果的证据范围都只到单节点；不用更改白名单或制造写入来验证。'],
            ['按 config 列出的行数记录当前健康节点总数', 'config 是成员配置，不能用配置数替代当前参与状态。'],
          ], answer: 2,
        },
      ],
    },
  ],
} satisfies Course;
