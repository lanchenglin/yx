import type { CommandCard } from "../kubectl-reference.js";

const docs = "https://dev.mysql.com/doc/refman/8.4/en/";

export const mysqlReference: CommandCard[] = [
  {
    id: "mysql-client-version",
    group: "客户端与练习库",
    task: "不连服务器，先确认手头的 mysql 客户端版本",
    command: "mysql --version",
    effect: "read",
    detail:
      "在系统终端运行，不在 mysql> 提示符里运行。它输出本地客户端版本就退出；不能用它判定当前数据库服务端是否支持 8.4 语法。",
    source: `${docs}mysql-command-options.html#option_mysql_version`,
  },
  {
    id: "mysql-server-context",
    group: "客户端与练习库",
    task: "分清服务端版本和当前默认库",
    command: "SELECT VERSION() AS server_version, DATABASE() AS default_db;",
    effect: "read",
    detail:
      "这是已连接后的 SQL。server_version 来自响应查询的服务端；default_db 为 NULL 是尚未选择库，并不代表连接失败或实例没有表。",
    source: `${docs}information-functions.html`,
  },
  {
    id: "mysql-select-schema",
    group: "客户端与练习库",
    task: "把已核对的练习库选为本会话默认库",
    command: "USE lab;",
    effect: "change",
    detail:
      "改变的是当前连接的默认库，不创建库、不写表，也不影响别人的连接。若不希望改变会话状态，在 SQL 里直接用 lab.tickets 等限定名。",
    source: `${docs}use.html`,
  },
  {
    id: "mysql-list-tables",
    group: "表、列与索引",
    task: "列出练习库中可见的表和视图，并区分类型",
    command: "SHOW FULL TABLES FROM lab;",
    effect: "read",
    detail:
      "看对象名旁的 Table_type：BASE TABLE 是基表，VIEW 是视图。FROM lab 限定库；结果受可见权限限制，不读取任何一行工单。",
    source: `${docs}show-tables.html`,
  },
  {
    id: "mysql-describe-columns",
    group: "表、列与索引",
    task: "核对关闭时间列的类型与可空性",
    command: "SHOW COLUMNS FROM lab.tickets WHERE Field = 'closed_at';",
    effect: "read",
    detail:
      "Type 是声明类型，Null 为 YES 表示允许空值。它不表示现有数据里一定有 NULL；Default 也不是某一行的实际值。",
    source: `${docs}show-columns.html`,
  },
  {
    id: "mysql-read-ddl",
    group: "表、列与索引",
    task: "查看练习表的完整定义和存储引擎",
    command: "SHOW CREATE TABLE lab.tickets\\G",
    effect: "read",
    detail:
      "SHOW 返回描述现有表的建表文本，可以核对 ENGINE、主键和约束，并不会建表。\\G 是 mysql 客户端的竖排发送符，末尾不用再写分号。",
    source: `${docs}show-create-table.html`,
  },
  {
    id: "mysql-index-parts",
    group: "表、列与索引",
    task: "按列序读懂联合索引，而不是用行数猜索引个数",
    command: "SHOW INDEX FROM lab.tickets;",
    effect: "read",
    detail:
      "把同一个 Key_name 的条目按 Seq_in_index 从 1 开始读，Column_name 给出列名。Non_unique 为 0 表示该索引不允许重复键；这些是定义，不是查询已选择的路径。",
    source: `${docs}show-index.html`,
  },
  {
    id: "mysql-filter-top",
    group: "筛选、排序与汇总",
    task: "在 blue 队列取最紧急的两张未结工单",
    command:
      "SELECT ticket_id, priority\nFROM lab.tickets\nWHERE queue = 'blue' AND closed_at IS NULL\nORDER BY priority DESC, ticket_id DESC\nLIMIT 2;",
    effect: "read",
    detail:
      "IS NULL 检验缺失的关闭时间；优先级相同就取编号更大的。主键 ticket_id 打破平局，LIMIT 2 是至多两行，不要求总有两张。",
    source: `${docs}select.html`,
  },
  {
    id: "mysql-group-count",
    group: "筛选、排序与汇总",
    task: "按队列同时数全部工单和已结工单",
    command:
      "SELECT queue, COUNT(*) AS total, COUNT(closed_at) AS closed\nFROM lab.tickets\nGROUP BY queue\nORDER BY queue;",
    effect: "read",
    detail:
      "每个有工单的队列得到一行。COUNT(closed_at) 忽略 NULL，COUNT(*) 不忽略行；两者之差就是该队列的未结数。",
    source: `${docs}aggregate-functions.html`,
  },
  {
    id: "mysql-having",
    group: "筛选、排序与汇总",
    task: "只列出至少有两张高优先级单的队列",
    command:
      "SELECT queue, COUNT(*) AS urgent\nFROM lab.tickets\nWHERE priority >= 3\nGROUP BY queue\nHAVING COUNT(*) >= 2\nORDER BY queue;",
    effect: "read",
    detail:
      "WHERE 先按单张工单的优先级筛行；HAVING 再按每组的计数筛队列。最后的 ORDER BY 只影响展示顺序，不改变计数。",
    source: `${docs}select.html`,
  },
  {
    id: "mysql-left-join",
    group: "筛选、排序与汇总",
    task: "把零工单的队列也留在报表里",
    command:
      "SELECT q.queue, COUNT(t.ticket_id) AS ticket_count\nFROM lab.queues AS q\nLEFT JOIN lab.tickets AS t ON t.queue = q.queue\nGROUP BY q.queue\nORDER BY q.queue;",
    effect: "read",
    detail:
      "练习表 lab.queues 每个队列名仅一行。LEFT JOIN 保留左侧队列；无匹配工单时 t.ticket_id 为 NULL，COUNT(t.ticket_id) 得 0，若写 COUNT(*) 就会把补位行也算入。",
    source: `${docs}join.html`,
  },
  {
    id: "mysql-query-plan",
    group: "执行计划与事务",
    task: "只观察简单 SELECT 的估算执行计划",
    command:
      "EXPLAIN FORMAT=TRADITIONAL\nSELECT ticket_id FROM lab.tickets WHERE queue = 'blue';",
    effect: "read",
    detail:
      "这里解释的是无副作用的单表读查询，不是变更预演。看 key（选中的索引）和 rows（InnoDB 估计要检查的行数），不能把估算写成实测。EXPLAIN ANALYZE 则会实际运行待分析的查询。",
    source: `${docs}explain-output.html`,
  },
  {
    id: "mysql-insert-plan",
    group: "执行计划与事务",
    task: "预演归档候选工单的写入计划，不实际归档",
    command:
      "EXPLAIN FORMAT=TRADITIONAL\nINSERT INTO lab.ticket_archive (ticket_id)\nSELECT ticket_id FROM lab.tickets WHERE closed_at IS NOT NULL;",
    effect: "preview",
    detail:
      "仅限获准的隔离练习，假定两张普通表已存在，无存储函数。保留前缀 EXPLAIN，看找出待归档编号的访问路径，不执行插入；这不是行数承诺，也不保证实际写入能通过约束。",
    source: `${docs}explain.html`,
  },
  {
    id: "mysql-tx-settings",
    group: "执行计划与事务",
    task: "核对本连接的自动提交设置和隔离级别",
    command: "SELECT @@SESSION.autocommit, @@SESSION.transaction_isolation;",
    effect: "read",
    detail:
      "结果描述当前会话设置。autocommit=1 时仍可显式开启事务，故不能据此断言此刻不在事务中；隔离级别关系到两次一致性读是否共用快照。",
    source: `${docs}server-system-variables.html#sysvar_transaction_isolation`,
  },
  {
    id: "mysql-readonly-transaction",
    group: "执行计划与事务",
    task: "在空闲的专用练习会话中划出只读事务的起止点",
    command:
      "START TRANSACTION READ ONLY;\nSELECT COUNT(*) FROM lab.tickets;\nCOMMIT;",
    effect: "change",
    detail:
      "这是真实的会话事务控制，不是预演；本段只读不写表。仅从没有未结束事务的专用练习连接开始，以免新的开始语句隐式提交原事务。COMMIT 结束这段读取。",
    source: `${docs}commit.html`,
  },
  {
    id: "mysql-session-thread",
    group: "连接与等待",
    task: "分别记下自己的连接号和 Performance Schema 线程号",
    command:
      "SELECT CONNECTION_ID() AS conn_id, PS_CURRENT_THREAD_ID() AS thread_id;",
    effect: "read",
    detail:
      "让两个练习会话各自报告结果。data_lock_waits 两端的 THREAD_ID 要同 thread_id 对照；不要把连接号或操作系统线程号当作它。",
    source: `${docs}performance-schema-functions.html`,
  },
  {
    id: "mysql-lock-edge",
    group: "连接与等待",
    task: "只观察两个已知练习线程之间的数据锁等待",
    command:
      "SELECT REQUESTING_THREAD_ID, BLOCKING_THREAD_ID\nFROM performance_schema.data_lock_waits\nWHERE REQUESTING_THREAD_ID IN (62, 63)\n  AND BLOCKING_THREAD_ID IN (62, 63);",
    effect: "read",
    detail:
      "62、63 是虚构编号。仅在隔离练习实例，把两处数字都替换为练习双方本次登记的线程号，再由已获准的观察会话查询。左列申请锁，右列阻塞它；零行只描述这次采样。",
    source: `${docs}performance-schema-data-lock-waits-table.html`,
  },
  {
    id: "mysql-binlog-position",
    group: "异步复制通道",
    task: "在已核对的源端取一个 binlog 检查点",
    command: "SHOW BINARY LOG STATUS\\G",
    effect: "read",
    detail:
      "在启用 binlog 且已有相应观察权限的练习源端查看 File、Position 与 Executed_Gtid_Set。位置要连同文件名记录，不是事务数；旧资料的 SHOW MASTER STATUS 在 8.4 已移除。",
    source: `${docs}show-binary-log-status.html`,
  },
  {
    id: "mysql-replica-status",
    group: "异步复制通道",
    task: "在单通道副本竖读接收、应用和延迟字段",
    command: "SHOW REPLICA STATUS\\G",
    effect: "read",
    detail:
      "在已获复制观察权限的练习副本上，先分别看 Replica_IO_Running（receiver）和 Replica_SQL_Running（applier），再对照接收与执行位置及错误。Seconds_Behind_Source 的 NULL 表示未定义，0 也不证明与源一致。8.4 已移除旧 SHOW SLAVE STATUS。",
    source: `${docs}show-replica-status.html`,
  },
  {
    id: "mysql-receiver",
    group: "异步复制通道",
    task: "单看默认通道的 receiver 是否连上、收过哪些 GTID",
    command:
      "SELECT SERVICE_STATE, RECEIVED_TRANSACTION_SET, LAST_ERROR_NUMBER\nFROM performance_schema.replication_connection_status\nWHERE CHANNEL_NAME = '';",
    effect: "read",
    detail:
      "空通道名表示默认通道。SERVICE_STATE 的 ON、OFF、CONNECTING 区分接收侧状态；接收集里有标识不等于事务已应用，也不意味着应用侧正常。",
    source: `${docs}performance-schema-replication-connection-status-table.html`,
  },
  {
    id: "mysql-applier-workers",
    group: "异步复制通道",
    task: "按 worker 检查默认通道的应用侧状态和最近错误号",
    command:
      "SELECT WORKER_ID, SERVICE_STATE, LAST_ERROR_NUMBER\nFROM performance_schema.replication_applier_status_by_worker\nWHERE CHANNEL_NAME = ''\nORDER BY WORKER_ID;",
    effect: "read",
    detail:
      "针对并行应用练习：协调线程分派事务，worker 执行。非零错误号是该 worker 最近一次导致其停止的错误线索；结合当前状态判断，不把单个 worker 的结果代替整个通道。",
    source: `${docs}performance-schema-replication-applier-status-by-worker-table.html`,
  },
  {
    id: "mysql-gtid-executed",
    group: "检查点与只读保护",
    task: "读当前服务器的全局已执行 GTID 集合",
    command: "SELECT @@GLOBAL.gtid_executed AS executed;",
    effect: "read",
    detail:
      "这不是接收线程的队列，也不限于一个复制通道。把结果与采样时刻、实例角色一起记录；区间里可能有空洞，不要把最大编号当完成进度。",
    source: `${docs}replication-options-gtids.html#sysvar_gtid_executed`,
  },
  {
    id: "mysql-gtid-subset",
    group: "检查点与只读保护",
    task: "判断副本是否已经覆盖一份源端检查点",
    command:
      "SELECT GTID_SUBSET('00000000-0000-4000-8000-000000000008:1-8',\n                   @@GLOBAL.gtid_executed) AS covered;",
    effect: "read",
    detail:
      "第一项是虚构练习源的无标签 GTID 检查点，第二项是本练习副本的执行集。1 表示检查点是子集，0 表示不全覆盖；不能据此推断之后的新提交或两边的表内容完全一致。",
    source: `${docs}gtid-functions.html`,
  },
  {
    id: "mysql-read-only-flags",
    group: "检查点与只读保护",
    task: "读取副本的两层只读保护，不更改策略",
    command: "SELECT @@GLOBAL.read_only, @@GLOBAL.super_read_only;",
    effect: "read",
    detail:
      "这两项限制客户端写入持久数据，super_read_only 更严；复制应用线程仍可写入源端变更。读数不是数据冻结、复制追平或已拥有独立备份的证据。",
    source: `${docs}server-system-variables.html#sysvar_read_only`,
  },
];
