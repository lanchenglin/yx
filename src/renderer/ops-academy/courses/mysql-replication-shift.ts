import type { Lesson } from "../types.js";

const source = (label: string, page: string) => ({
  label: `MySQL 8.4：${label}`,
  url: `https://dev.mysql.com/doc/refman/8.4/en/${page}.html`,
});

export const replicationShift: Lesson = {
  id: "replication-shift",
  title: "夜班交接：结算批次 B17 为什么还显示待结？",
  goal: "沿一次报表读旧事件，把请求追到具体副本、通道、worker 和阻塞事务；交班时分别说明复制追到哪里、报表看到了什么、哪些事还没有验证。",
  notes: [
    "这是 MySQL 8.4 异步复制的纸面推演。摘录均为虚构，时间统一为 UTC；R7、S 等是不同实例 UUID 的简写，T 是一笔事务 GTID 的简写。只读题内证据，不连接实例或实施变更。",
    "读池名不等于实例身份。把请求命中的副本 UUID 与该副本上的 Channel_Name、Source_UUID 配成一组，再把带日期的 Last_IO_Error_Timestamp、Last_SQL_Error_Timestamp 放回各自的采样窗口。",
    "并行应用时，coordinator 从 relay log 分派事务，worker 执行。SERVICE_STATE=ON 也包括空闲线程。要定位锁等待，先从目标通道上正在应用那笔事务的 worker 取 THREAD_ID，再对照 data_lock_waits 中请求方和阻塞方。",
    "同一个 worker 重试同一笔事务，不是重复提交，也不是跳过。在途重试次数、最近导致线程停止的错误、最近完成应用的事务是三个不同的观察量。",
    "源端提交边界、副本应用位置、报表事务的读视图可能各有各的时间。交接单应写明证据覆盖的时刻和业务范围；历史恢复能力另看独立备份、后续日志和隔离恢复验证。",
  ],
  sources: [
    source("通道身份、最近错误时间与应用坐标", "show-replica-status"),
    source(
      "协调线程的调度状态",
      "performance-schema-replication-applier-status-by-coordinator-table",
    ),
    source(
      "worker 的线程标识、当前事务与重试",
      "performance-schema-replication-applier-status-by-worker-table",
    ),
    source(
      "InnoDB 锁的请求方和阻塞方",
      "performance-schema-data-lock-waits-table",
    ),
    source(
      "活动事务的标识、开始时间与当前语句",
      "information-schema-innodb-trx-table",
    ),
    source("应用线程重试事务的条件与上限", "replication-options-replica"),
    source("InnoDB 一致性非锁定读", "innodb-consistent-read"),
    source("基线与时间点恢复", "point-in-time-recovery"),
  ],
  questions: [
    {
      id: "bind-report-read",
      kind: "case",
      stem: "02:10｜源上已结算的批次 B17 在报表里仍为待结。另一位同事在同一个读池看见了新值。哪份复制状态才属于这次读旧请求？",
      evidence: `模拟请求记录：读旧请求 q17 → 读池 → @@server_uuid=R7；读到新值的请求 q18 → 同一读池 → R8。
批次 B17 的提交回执来自源 UUID=S。值班簿登记的入站通道（UUID 均为简写）：
副本   Channel_Name   Source_UUID
R7     ledger         S
R7     audit          A
R8     ledger         S`,
      choices: [
        [
          "R8 的 ledger；两次请求使用同一个读池",
          "q18 命中 R8。它的结果能作对照，但 R8 的复制状态解释不了 q17 在 R7 上读到了什么。",
        ],
        [
          "R7 的 ledger；同时核对副本 UUID=R7、通道 ledger、Source_UUID=S",
          "请求记录确定了读取实例，提交回执确定了来源；三者对上，后续的线程与锁样本才属于要查的路径。",
        ],
        [
          "R7 的 audit；只要采样来自读旧的实例即可",
          "这行确实属于 R7，却是从 A 接收事件的通道，不是 B17 的来源。",
        ],
        [
          "合并两台副本的 ledger，取采样较新的一行",
          "通道名只在各自的副本上标识通道，取最新行可能把 q18 的状态当成 q17 的证据。",
        ],
      ],
      answer: 1,
    },
    {
      id: "date-the-errors",
      kind: "output",
      stem: "02:11｜R7 的 ledger 通道曾报过连接失败和重复键。12 月 2 日 B17 读旧时，哪项判断能同时解释归档和现场采样？",
      evidence: `模拟摘录，同一副本、同一通道，均为 UTC：
归档① Replica_SQL_Running=No，Last_SQL_Errno=1062，Last_SQL_Error_Timestamp='261201 02:10:05'
归档② Replica_IO_Running=Connecting，Last_IO_Errno=2003，Last_IO_Error_Timestamp='261202 02:06:14'
12-02 02:10:30、02:11:00：两次均为 Replica_IO_Running=Yes、Replica_SQL_Running=Yes；同一源文件的 Read_Source_Log_Pos 从 8320 到 8560。`,
      choices: [
        [
          "重复键发生在今天 02:10，按当前应用线程已停止交接",
          "时间格式为 YYMMDD hh:mm:ss。1062 的日期是 12 月 1 日，不能只按钟点相近就归到这次告警。",
        ],
        [
          "当前仍连不上源，应用侧只是在消耗断连前的积压",
          "这能解释归档②的风险，却解释不了当前窗口接收线程已连接且读取位置还在推进。",
        ],
        [
          "两次线程都是 Yes，因此应用侧已执行 B17",
          "运行状态不是指定事务的完成记录；正在运行的 worker 也可能在等锁。",
        ],
        [
          "今天 02:06 有接收错误；目前接收在推进，昨天的 SQL 错误不能解释今天 B17 是否已应用",
          "按错误类别、日期和当前样本分开看。先前的连接故障可能造成积压，但还要到应用侧追踪 B17。",
        ],
      ],
      answer: 3,
    },
    {
      id: "follow-the-worker",
      kind: "output",
      stem: "02:12｜结算回执把 B17 对应到事务 T。要判断 R7 上应用 T 的线程是否在等锁，拿哪个编号去匹配 data_lock_waits.REQUESTING_THREAD_ID？",
      evidence: `模拟 Performance Schema 摘录（T、U 为不同事务简写）：
by_coordinator：ledger  THREAD_ID=600  SERVICE_STATE=ON
by_worker：CHANNEL_NAME  WORKER_ID  THREAD_ID  APPLYING_TRANSACTION
           ledger        1          611        U
           ledger        2          612        T
           audit         2          712        （空）`,
      choices: [
        [
          "612；ledger 的 worker 2 正在应用 T",
          "先用通道和在途事务锁定 worker 行，再用该行的 Performance Schema THREAD_ID 寻找请求锁的线程。仅看到这行还不能断言它已在等锁。",
        ],
        [
          "600；协调线程 ON，所以锁应记在它名下",
          "协调线程负责分派。ON 不表示它替执行 T 的 worker 请求了数据锁。",
        ],
        [
          "2；WORKER_ID 就是锁表里的线程标识",
          "2 是该通道内的 worker 编号，不是 THREAD_ID；audit 通道也有自己的 worker 2。",
        ],
        [
          "712；同一副本上编号相同的 worker 可以合并查看",
          "712 属于 audit，且未显示正在应用 T。跨通道合并会指向另一线程。",
        ],
      ],
      answer: 0,
    },
    {
      id: "identify-lock-holder",
      kind: "output",
      stem: "02:13｜R7 的 ledger worker 正在应用 B17，值班员发现两个长事务。哪一个有直接证据阻塞了这笔应用？",
      evidence: `模拟同刻采样：应用 B17 的 worker THREAD_ID=612。
data_lock_waits（ENGINE=INNODB）：REQUESTING_THREAD_ID=612，BLOCKING_THREAD_ID=846，BLOCKING_ENGINE_TRANSACTION_ID=9003。
INNODB_TRX：TRX_ID  TRX_STARTED  TRX_QUERY（当前语句）
            9001    00:25:00     SELECT …
            9003    01:58:00     NULL`,
      choices: [
        [
          "9001；它的开始时间最早，应当最先调查它持有的锁",
          "开始得早只说明事务年龄。题给等待关系指向 9003，没有从 612 指向 9001 的证据。",
        ],
        [
          "612；REQUESTING 表明它拿着别人需要的那把锁",
          "这个方向反了：在这条等待关系里 612 是请求方，846 所在事务持有阻塞它的锁。",
        ],
        [
          "9003；把等待关系和事务开始时间交给该会话负责人核实",
          "阻塞事务 ID 直接对应 9003。TRX_QUERY 为 NULL 只表示此刻没有正在执行的语句，不等于事务已结束或锁已释放。",
        ],
        [
          "没有阻塞方；9003 当前没有 SQL，9001 又不在等待行里",
          "事务可以跨越多条语句。当前语句为空不能推翻锁表中已采到的等待关系。",
        ],
      ],
      answer: 2,
    },
    {
      id: "retry-is-not-stop",
      kind: "output",
      stem: "02:14｜R7/ledger 上负责 B17 的 worker 出现了 1205。有人要把它记成“应用线程已报错停止”。同一 worker 的这份记录支持哪句话？",
      evidence: `模拟 replication_applier_status_by_worker，T 为 B17 的事务：
02:13:20、02:14:20：SERVICE_STATE 均为 ON，APPLYING_TRANSACTION 均为 T。
APPLYING_TRANSACTION_RETRIES_COUNT：1 → 2
02:14:20：APPLYING_TRANSACTION_LAST_TRANSIENT_ERROR_NUMBER=1205（锁等待超时），LAST_ERROR_NUMBER=0。`,
      choices: [
        [
          "B17 已提交两遍；应按重复结算交接",
          "次数统计的是同一在途事务的重试，不是成功提交次数，更不能替代结算结果。",
        ],
        [
          "T 因临时错误发生过重试；当前仍在应用，尚无它成功或导致线程停止的证据",
          "1205 位于在途事务的临时错误字段；ON、同一 T 和递增的重试数与继续尝试相符。后续要看完成记录或停错记录。",
        ],
        [
          "1205 已使 worker 停止；ON 只说明协调线程还活着",
          "这是 worker 自己的行，不是协调线程的状态。导致该 worker 停止的最近错误字段也不是 1205。",
        ],
        [
          "LAST_ERROR_NUMBER=0，说明应用 T 从未遇到锁超时",
          "这个零回答的是有没有记录到令线程停止的错误，不能抹去在途事务的临时错误和重试记录。",
        ],
      ],
      answer: 1,
    },
    {
      id: "bound-the-checkpoint",
      kind: "output",
      stem: "02:16｜阻塞 B17 的会话按原流程自然结束。业务问“追到哪个批次了”，哪句既用上了应用进度，又没有夸大恢复范围？",
      evidence: `模拟结算记录：源 S 在 02:08 提交 B17 的事务 T，提交后的检查点 C=(ledger.000031, 8010)。
R7/ledger 始终来自 S；本段无过滤、跳过或重置。02:16 等待边已消失，worker 2 的 LAST_APPLIED_TRANSACTION=T。
同刻 R7：Relay_Source_Log_File=ledger.000031，Exec_Source_Log_Pos=8220；源 S 的最新提交边界已到同文件 9100。`,
      choices: [
        [
          "可确认 R7 已到源的 02:16 最新边界；两边文件名相同",
          "同一文件才能直接对照这里的位置，但 8220 不是 9100。证据并未确认当前源尾部已全部应用。",
        ],
        [
          "只能确认锁已释放，不能确认 T 是否应用完",
          "如果只有等待边消失，确实不能确认。但 worker 的 LAST_APPLIED_TRANSACTION 明确记录了 T。",
        ],
        [
          "可确认 B17 前后所有结算数据在两端逐行相同",
          "执行坐标和一个 worker 的完成记录不比较表内容，不能替代业务范围明确的核对。",
        ],
        [
          "R7 的应用位置已越过 02:08 的 C，且 T 已应用；源之后的提交另核",
          "比较的是同源、同文件的应用低水位，而不是接收位置；再以 worker 的完成记录对上 B17。这个结论有明确的时间和事务边界。",
        ],
      ],
      answer: 3,
    },
    {
      id: "separate-the-read-view",
      kind: "case",
      stem: "02:17｜R7 已应用 B17 的结算事务，但原报表仍读到“待结”。要不要据此重新报复制停滞？",
      evidence: `模拟记录：B17 唯一相关变更是 待结 → 已结；R7/ledger 在 02:16 确认已应用。
同是 R7 上对 InnoDB 基表的普通 SELECT，无缓存、无本会话写入。
报表 q17：REPEATABLE READ，同一事务 02:09 首次一致性读为待结，02:17 再读仍为待结。
核对会话：02:17 新事务首次一致性读为已结。`,
      choices: [
        [
          "不据此重报；旧事务沿用 02:09 的读视图，新事务看到了已结",
          "两个结果来自同一副本，却不在同一读视图。这里的差异符合 REPEATABLE READ，单靠旧会话的重复读取不能推翻 T 已应用的证据。",
        ],
        [
          "应该重报；worker 的提交会立即刷新所有已打开事务的读视图",
          "在题定隔离级别下，普通一致性读沿用该事务首次一致性读建立的快照，而不是每次都取最新状态。",
        ],
        [
          "改按读池错路由交接；返回值不同说明至少一次读了另一台副本",
          "两个请求都确认在 R7。实例身份已固定，题中不同的是读视图的建立时刻。",
        ],
        [
          "新旧结果不能同时成立，优先按业务表损坏上报",
          "旧快照和新快照可以各自读到正确版本。此处没有在相同可见性边界下出现矛盾的数据。",
        ],
      ],
      answer: 0,
    },
    {
      id: "handoff-with-limits",
      kind: "case",
      stem: "02:20｜结算组问 B17 是否可结案；审计组另问能否还原结算前的 02:07。留给下一班哪条记录最有用？",
      evidence: `模拟交接卡：R7/ledger（源 S）已越过 02:08 检查点；02:17 源和 R7 的新读视图均见 B17 已结，尚未核对其他批次。
原报表刷新批次的约定时刻为 02:25，尚无那次结果。02:07 的独立备份基线、后续日志覆盖和隔离恢复记录尚未核验；本班只有观察权限。`,
      choices: [
        [
          "把 B17 原报表和历史恢复请求一并结案，以 02:17 核对结果为依据",
          "新视图的单批结果既不是报表下一次刷新的回执，也没有证明 02:07 的历史状态可以还原。",
        ],
        [
          "统一标成复制仍失败，把 02:25 的报表刷新当作唯一恢复证据",
          "已确认的历史检查点和 B17 新视图核对不应被抹去；报表刷新验证的是业务读路径，不是独立恢复能力。",
        ],
        [
          "记录通道、检查点及 B17 核对结果；报表负责人 02:25 复核刷新，备份负责人另验 02:07 恢复材料",
          "把已证实、待复核和负责人分开。若新读视图仍旧，保留请求命中的实例与时间再升级；历史恢复须核对目标前基线、连续日志并在隔离环境验证。",
        ],
        [
          "将 02:07 标为不可恢复，只留下 02:25 的报表待办",
          "未核验不等于备份不存在。应保留恢复请求和验证责任人，不能用复制进度替它下结论。",
        ],
      ],
      answer: 2,
    },
  ],
};
