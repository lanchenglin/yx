import type { Question } from "../types.js";

const manual = "https://dev.mysql.com/doc/refman/8.4/en/";
const source = (label: string, page: string) => ({
  label: `MySQL 8.4：${label}`,
  url: `${manual}${page}`,
});

export const pathNotes = [
  "交接日志坐标时，先写清副本 UUID、通道名和源 UUID，再写文件名与文件内位置。接收侧的源坐标是 (Source_Log_File, Read_Source_Log_Pos)；应用侧的源坐标是 (Relay_Source_Log_File, Exec_Source_Log_Pos)。在同一源连续轮转的日志序列中，先看文件序号；不同文件的 position 不能直接相减。",
  "在 Performance Schema 中，replication_connection_status 看接收线程，replication_applier_status_by_coordinator 看协调线程分派，replication_applier_status_by_worker 看各 worker 应用。协调线程把事务送入队列不等于 worker 已提交；并行应用时，汇总执行坐标也可能只表示此前事务均已提交的边界，而不是最近一笔提交的位置。",
];

export const pathSources = [
  source("二进制日志的文件序列", "binary-log.html"),
  source("复制通道及其独立状态", "replication-channels.html"),
  source(
    "接收线程状态",
    "performance-schema-replication-connection-status-table.html",
  ),
  source(
    "协调线程与分派队列",
    "performance-schema-replication-applier-status-by-coordinator-table.html",
  ),
  source(
    "各 worker 的应用记录",
    "performance-schema-replication-applier-status-by-worker-table.html",
  ),
];

export const pathDrills: Question[] = [
  {
    id: "applier-source-coordinate",
    kind: "output",
    stem: "源端同事要在自己的 binlog 中找副本的应用进度。应把哪一对值交给他？",
    evidence:
      "模拟副本摘录：同一条通道，坐标均有效\nSource_Log_File: binlog.000018\nRead_Source_Log_Pos: 4800\nRelay_Log_File: relay.000061\nRelay_Log_Pos: 3400\nRelay_Source_Log_File: binlog.000018\nExec_Source_Log_Pos: 2900",
    choices: [
      [
        "binlog.000018，4800",
        "这是 receiver 从源读到的位置，不能当作应用进度。",
      ],
      [
        "relay.000061，3400",
        "这是应用侧在副本本地 relay log 中的坐标；源端没有这份中继日志。",
      ],
      [
        "binlog.000018，2900",
        "Relay_Source_Log_File 和 Exec_Source_Log_Pos 是配套字段，表示应用侧在源 binlog 中的坐标。",
      ],
      [
        "binlog.000018，3400",
        "文件取自源，位置却取自本地中继日志；即便对应同一事件，两份文件中的偏移也不必相同。",
      ],
    ],
    answer: 2,
  },
  {
    id: "receiver-after-rotation",
    kind: "output",
    stem: "监控因接收位置变小而报“倒退”。两次采样之间，同一源的 binlog 正常轮转，副本和通道未变。哪条判断正确？",
    evidence:
      "模拟副本摘录\n时刻   Source_Log_File  Read_Source_Log_Pos\n09:10  binlog.000018    9600\n09:11  binlog.000019     360",
    choices: [
      [
        "接收坐标已进入下一个文件，两个偏移量不能直接相减",
        "文件序号从 18 到 19；360 是新文件内的位置，并不比旧文件内的 9600 更早。",
      ],
      [
        "receiver 在同一份日志中回退了 9240 字节",
        "相减的前提是偏移来自同一文件，这里文件名已经改变。",
      ],
      [
        "两次采样间 receiver 恰好又读了 360 字节",
        "360 只是第二个坐标；它没有计入旧文件在第一次采样后还有多少内容。",
      ],
      [
        "应用侧也已经越过 binlog.000018 的末尾",
        "两个字段均来自接收侧，没有应用侧坐标。",
      ],
    ],
    answer: 0,
  },
  {
    id: "receiver-identity",
    kind: "output",
    stem: "要交接的是副本 R2 的 sales 通道。报表合并了两台副本的接收线程记录，哪句能写进这条通道的交接单？",
    evidence:
      "模拟汇总：每行先登记本机 @@server_uuid，再摘录本机 replication_connection_status；UUID 均略写\n本机  CHANNEL_NAME  SOURCE_UUID  SERVICE_STATE\nR1    sales         A            ON\nR2    sales         A            CONNECTING\nR2    stock         B            ON",
    choices: [
      [
        "该 receiver 在线，因为 sales 连源 A 的记录是 ON",
        "那条 ON 记录来自 R1；即使源和通道名相同，也不是同一台副本上的线程。",
      ],
      [
        "该 receiver 在线，因为 R2 连源 B 的记录是 ON",
        "副本选对了，但那行是 stock 通道，不能代表 sales。",
      ],
      [
        "该通道的 worker 已停，因为接收状态是 CONNECTING",
        "接收状态不能代替 worker 状态；即使暂时没连上源，应用侧也可能处理已有的中继日志。",
      ],
      [
        "该 receiver 线程存在，正在尝试连接；这行没有报告应用侧状态",
        "按 R2 和 sales 选中第二行。CONNECTING 不等于已经连上；SOURCE_UUID 也不能代替连接状态。",
      ],
    ],
    answer: 3,
  },
  {
    id: "queued-versus-applied",
    kind: "output",
    stem: "值班员看到协调线程的 LAST_PROCESSED_TRANSACTION 已到 A:52，就把它记为“已应用”。同一通道的 worker 记录支持这个结论吗？",
    evidence:
      "模拟 Performance Schema 摘录（同一时刻，A 为源 UUID 简写）\nreplication_applier_status_by_coordinator\nLAST_PROCESSED_TRANSACTION: A:52\nreplication_applier_status_by_worker\nWORKER_ID  LAST_APPLIED_TRANSACTION  APPLYING_TRANSACTION\n2          A:49                      A:52",
    choices: [
      [
        "支持；协调线程要等 worker 提交后才会把它记作 LAST_PROCESSED_TRANSACTION",
        "协调线程记录的是已放入 worker 队列的事务，不是 worker 的提交回执。",
      ],
      [
        "不支持；A:52 已分派，worker 2 正在应用它，尚不能记作应用完成",
        "看同一个 GTID 出现在哪一列：APPLYING_TRANSACTION 是正在应用，LAST_APPLIED_TRANSACTION 才是这个 worker 最近完成的事务。",
      ],
      [
        "不支持；A:52 还在源端，receiver 尚未取到它",
        "协调线程能将它分派给 worker，说明事件已经走过接收阶段。",
      ],
      [
        "支持；A:49 到 A:52 之间的每笔事务都是 worker 2 完成的",
        "这两列不是该 worker 负责的连续编号区间，中间的事务也可能由其他 worker 处理。",
      ],
    ],
    answer: 1,
  },
  {
    id: "parallel-low-water-mark",
    kind: "output",
    stem: "同一通道并行应用，允许不按源顺序提交。有人认为汇总执行坐标和 worker 记录矛盾。哪种解释能同时保留这两份证据？",
    evidence:
      "模拟同一时刻的记录（A 为源 UUID 简写）\n源 binlog.000031：A:21 从位置 900 开始，A:22 从位置 1420 开始\nRelay_Source_Log_File: binlog.000031\nExec_Source_Log_Pos: 900\nworker 2 的 LAST_APPLIED_TRANSACTION: A:22",
    choices: [
      [
        "位置 900 是所有 worker 已提交事务的位置上限，所以 A:22 不可能完成",
        "并行应用时，汇总坐标不是每个 worker 所到位置的上限。",
      ],
      [
        "A:22 完成就证明 A:21 已经完成",
        "这里允许不按源顺序提交，不能从后一笔完成推定前一笔也完成。",
      ],
      [
        "900 可以是连续已提交的低水位；A:22 已由 worker 2 应用，A:21 是否完成还需单独核对",
        "低水位保证其前面的事务已提交，不断言其后的事务都未提交。要核对 A:21，应查该 GTID 是否在副本执行集中。",
      ],
      [
        "900 是 relay log 的本地偏移，找不到它对应哪个源文件",
        "这里给的是成对的源坐标；本地偏移的字段名是 Relay_Log_Pos。",
      ],
    ],
    answer: 2,
  },
];

export const gtidNotes = [
  "GTID_SUBTRACT(C, E) 列出检查点 C 中存在、执行集 E 中没有的事务；交换参数得到的是另一份清单。各来源 UUID 的区间分别做差，不能用另一来源的同号事务抵数。",
  "源的 gtid_purged 是 gtid_executed 的子集：这些标识仍在执行历史中，但本机现存 binlog 没有相应事务。自动定位协商的是要补发哪些事务，不能根据标识重建已不存在的日志事件。",
];

export const gtidSources = [
  source(
    "GTID_SUBTRACT 的差集方向",
    "gtid-functions.html#function_gtid-subtract",
  ),
  source(
    "gtid_purged 与已执行集合",
    "replication-options-gtids.html#sysvar_gtid_purged",
  ),
];

export const gtidDrills: Question[] = [
  {
    id: "subtract-by-origin",
    kind: "output",
    stem: "要列出源检查点 C 中副本执行集 E 尚未覆盖的每个 GTID。按来源分别求 GTID_SUBTRACT(C, E)，结果是什么？",
    evidence:
      "模拟集合（A、B、X 是不同来源 UUID 的简写）\nC = A:1-6,B:1-4\nE = A:1-4:6,B:1-2,X:1",
    choices: [
      ["X:1", "这是反方向 E 减 C 的结果：只在副本执行集中出现。"],
      [
        "A:5,B:3-4",
        "A 的 6 已覆盖但 5 是空洞；B 只覆盖到 2，缺 3、4。X 不属于检查点。",
      ],
      ["B:3-4", "A 的最大编号相同也不能忽略区间中的 A:5。"],
      [
        "A:5",
        "E 中的 A:3、A:4 不能抵消 C 中的 B:3、B:4；编号要连同来源一起比。",
      ],
    ],
    answer: 1,
  },
  {
    id: "purged-still-executed",
    kind: "output",
    stem: "一台源实例正常清理了旧 binlog。关于 A:12，哪句话同时符合下面两个全局变量？",
    evidence:
      "模拟源端摘录（A 为源 UUID 简写）\n@@GLOBAL.gtid_executed: A:1-40\n@@GLOBAL.gtid_purged:   A:1-16",
    choices: [
      [
        "A:12 已从执行历史扣除，实际执行集是 A:17-40",
        "gtid_purged 是 gtid_executed 的子集，不是要从执行历史注销的标识。",
      ],
      [
        "当前源 binlog 仍能提供 A:12，因为执行集里有它",
        "执行集保存的是标识；A:12 同时属于 purged，当前源 binlog 已无相应事件。",
      ],
      [
        "副本也一定已经执行了 A:12，否则源不能清理这段日志",
        "这两个集合都来自源，不能据此推出任一副本的执行进度。",
      ],
      [
        "源仍记录 A:12 已执行，但本机现存 binlog 没有它的事务事件",
        "12 同时落在 1–40 和 1–16 内；保留事务标识不等于保留可重发的事件。",
      ],
    ],
    answer: 3,
  },
  {
    id: "extra-source-uuid",
    kind: "output",
    stem: "自动定位报错 ER_REPLICA_HAS_MORE_GTIDS_THAN_SOURCE 检查的是当前源自己 UUID 下的额外事务。两台副本中，哪台的记录符合这个条件？",
    evidence:
      "模拟握手时的完整集合（当前源 UUID 为 A；B 是另一来源；源在采样期间无新提交）\n源执行集：A:1-20\nR1 已接收或已执行：A:1-19,B:1-70\nR2 已接收或已执行：A:1-21",
    choices: [
      [
        "只有 R2；它有源未记录的 A:21，R1 的额外事务属于 B",
        "A:21 带当前源 UUID 却不在源历史中。R1 在 A 上反而少了 A:20，B 的 70 笔既不能弥补这笔缺口，也不满足这个报错条件。",
      ],
      [
        "只有 R1；按 GTID 总个数，它比源多得最多",
        "该错误比较指定来源下的成员，不比较跨来源合计数量。",
      ],
      [
        "两台都是；只要副本有任意标识不在源执行集，就符合这个错误",
        "R1 的额外标识来自 B；副本曾从其他来源接收事务，不等于当前源丢了自己的历史。",
      ],
      [
        "两台都不是；R2 的 A:21 只是表示源比 R2 多一笔",
        "集合方向反了：21 出现在 R2，而源的 A 区间止于 20。",
      ],
    ],
    answer: 0,
  },
  {
    id: "auto-position-handshake",
    kind: "output",
    stem: "副本重新连接时使用 GTID 自动定位。源保留全部事务，接收集中的事务均已完整写入本通道的 relay log。源需要发送哪一段？",
    evidence:
      "模拟握手快照（A 为源 UUID 简写）\n源 binlog 中有：A:1-14\n副本 @@GLOBAL.gtid_executed：A:1-8\n本通道 RECEIVED_TRANSACTION_SET：A:7-11",
    choices: [
      [
        "A:9-14",
        "这只扣除了已执行的 1–8，会把本通道已收全的 9–11 也算成需要重发。",
      ],
      [
        "A:1-6 和 A:12-14",
        "这只扣除了本通道接收集，漏掉了全局执行集已覆盖的 1–6。",
      ],
      [
        "A:12-14",
        "握手报告已执行与本通道已接收集合的并集 A:1-11；只需发送不在并集中的 12–14。9–11 不必重传，但仍待应用。",
      ],
      [
        "A:1-6 和 A:9-14",
        "这是只排除了两集合的交集 7–8；握手用并集，而非要求一笔事务既已接收又已执行。",
      ],
    ],
    answer: 2,
  },
  {
    id: "purged-required-range",
    kind: "output",
    stem: "另一条通道自动定位失败。源的较新 binlog 仍在；是哪一段历史让这次连接无法仅靠当前源追平？",
    evidence:
      "模拟错误：ER_SOURCE_HAS_PURGED_REQUIRED_GTIDS（A 为源 UUID 简写）\n源 gtid_executed：A:1-15；gtid_purged：A:1-10\n源现存 binlog：A:11-15\n副本已执行：A:1-6；本通道已收全但尚未执行：A:7-8",
    choices: [
      [
        "A:1-10 全都是缺口；源一清理，副本就需要重取这十笔",
        "1–6 已在副本执行集中，7–8 已完整收到，源清理不会让这些标识从握手集合消失。",
      ],
      [
        "A:9-10；它们既未收到也未执行，而源已无相应事件可发",
        "握手之后待补的是 9–15，其中 9–10 已清理。即使 11–15 还在，自动定位也不能补出前两笔历史。",
      ],
      [
        "A:11-15；这五笔还没执行，因此就是源已清理的部分",
        "未执行与源已清理是两个条件；这五笔对应的日志仍在源上。",
      ],
      [
        "没有缺口；源可以从 gtid_executed 里的 A:1-15 重新生成事件",
        "标识只说明事务身份，不包含事务内容；重新协商同一份历史不能补全缺失事件。",
      ],
    ],
    answer: 1,
  },
];
