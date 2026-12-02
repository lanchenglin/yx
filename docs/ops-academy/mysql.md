# MySQL 命令速查

共 27 张卡片。SQL 在获准的 MySQL 教学会话中解读；\G 是 mysql 客户端纵向显示终结符。复制字段请按实际服务端版本判断。

仅用于教学和人工核对，学堂不执行命令。[打开网页手册](http://127.0.0.1:43123/?view=commands&tool=mysql)。

## 客户端与练习库

### 不连服务器，先确认手头的 mysql 客户端版本 · 只读观察

```text
mysql --version
```

在系统终端运行，不在 mysql> 提示符里运行。它输出本地客户端版本就退出；不能用它判定当前数据库服务端是否支持 8.4 语法。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/mysql-command-options.html#option_mysql_version)

### 分清服务端版本和当前默认库 · 只读观察

```text
SELECT VERSION() AS server_version, DATABASE() AS default_db;
```

这是已连接后的 SQL。server_version 来自响应查询的服务端；default_db 为 NULL 是尚未选择库，并不代表连接失败或实例没有表。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/information-functions.html)

### 把已核对的练习库选为本会话默认库 · 写入变更

```text
USE lab;
```

改变的是当前连接的默认库，不创建库、不写表，也不影响别人的连接。若不希望改变会话状态，在 SQL 里直接用 lab.tickets 等限定名。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/use.html)

## 表、列与索引

### 列出练习库中可见的表和视图，并区分类型 · 只读观察

```text
SHOW FULL TABLES FROM lab;
```

看对象名旁的 Table_type：BASE TABLE 是基表，VIEW 是视图。FROM lab 限定库；结果受可见权限限制，不读取任何一行工单。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/show-tables.html)

### 核对关闭时间列的类型与可空性 · 只读观察

```text
SHOW COLUMNS FROM lab.tickets WHERE Field = 'closed_at';
```

Type 是声明类型，Null 为 YES 表示允许空值。它不表示现有数据里一定有 NULL；Default 也不是某一行的实际值。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/show-columns.html)

### 查看练习表的完整定义和存储引擎 · 只读观察

```text
SHOW CREATE TABLE lab.tickets\G
```

SHOW 返回描述现有表的建表文本，可以核对 ENGINE、主键和约束，并不会建表。\G 是 mysql 客户端的竖排发送符，末尾不用再写分号。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/show-create-table.html)

### 按列序读懂联合索引，而不是用行数猜索引个数 · 只读观察

```text
SHOW INDEX FROM lab.tickets;
```

把同一个 Key_name 的条目按 Seq_in_index 从 1 开始读，Column_name 给出列名。Non_unique 为 0 表示该索引不允许重复键；这些是定义，不是查询已选择的路径。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/show-index.html)

## 筛选、排序与汇总

### 在 blue 队列取最紧急的两张未结工单 · 只读观察

```text
SELECT ticket_id, priority
FROM lab.tickets
WHERE queue = 'blue' AND closed_at IS NULL
ORDER BY priority DESC, ticket_id DESC
LIMIT 2;
```

IS NULL 检验缺失的关闭时间；优先级相同就取编号更大的。主键 ticket_id 打破平局，LIMIT 2 是至多两行，不要求总有两张。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/select.html)

### 按队列同时数全部工单和已结工单 · 只读观察

```text
SELECT queue, COUNT(*) AS total, COUNT(closed_at) AS closed
FROM lab.tickets
GROUP BY queue
ORDER BY queue;
```

每个有工单的队列得到一行。COUNT(closed_at) 忽略 NULL，COUNT(*) 不忽略行；两者之差就是该队列的未结数。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html)

### 只列出至少有两张高优先级单的队列 · 只读观察

```text
SELECT queue, COUNT(*) AS urgent
FROM lab.tickets
WHERE priority >= 3
GROUP BY queue
HAVING COUNT(*) >= 2
ORDER BY queue;
```

WHERE 先按单张工单的优先级筛行；HAVING 再按每组的计数筛队列。最后的 ORDER BY 只影响展示顺序，不改变计数。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/select.html)

### 把零工单的队列也留在报表里 · 只读观察

```text
SELECT q.queue, COUNT(t.ticket_id) AS ticket_count
FROM lab.queues AS q
LEFT JOIN lab.tickets AS t ON t.queue = q.queue
GROUP BY q.queue
ORDER BY q.queue;
```

练习表 lab.queues 每个队列名仅一行。LEFT JOIN 保留左侧队列；无匹配工单时 t.ticket_id 为 NULL，COUNT(t.ticket_id) 得 0，若写 COUNT(*) 就会把补位行也算入。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/join.html)

## 执行计划与事务

### 只观察简单 SELECT 的估算执行计划 · 只读观察

```text
EXPLAIN FORMAT=TRADITIONAL
SELECT ticket_id FROM lab.tickets WHERE queue = 'blue';
```

这里解释的是无副作用的单表读查询，不是变更预演。看 key（选中的索引）和 rows（InnoDB 估计要检查的行数），不能把估算写成实测。EXPLAIN ANALYZE 则会实际运行待分析的查询。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/explain-output.html)

### 预演归档候选工单的写入计划，不实际归档 · 变更预演

```text
EXPLAIN FORMAT=TRADITIONAL
INSERT INTO lab.ticket_archive (ticket_id)
SELECT ticket_id FROM lab.tickets WHERE closed_at IS NOT NULL;
```

仅限获准的隔离练习，假定两张普通表已存在，无存储函数。保留前缀 EXPLAIN，看找出待归档编号的访问路径，不执行插入；这不是行数承诺，也不保证实际写入能通过约束。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/explain.html)

### 核对本连接的自动提交设置和隔离级别 · 只读观察

```text
SELECT @@SESSION.autocommit, @@SESSION.transaction_isolation;
```

结果描述当前会话设置。autocommit=1 时仍可显式开启事务，故不能据此断言此刻不在事务中；隔离级别关系到两次一致性读是否共用快照。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/server-system-variables.html#sysvar_transaction_isolation)

### 在空闲的专用练习会话中划出只读事务的起止点 · 写入变更

```text
START TRANSACTION READ ONLY;
SELECT COUNT(*) FROM lab.tickets;
COMMIT;
```

这是真实的会话事务控制，不是预演；本段只读不写表。仅从没有未结束事务的专用练习连接开始，以免新的开始语句隐式提交原事务。COMMIT 结束这段读取。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/commit.html)

## 连接与等待

### 分别记下自己的连接号和 Performance Schema 线程号 · 只读观察

```text
SELECT CONNECTION_ID() AS conn_id, PS_CURRENT_THREAD_ID() AS thread_id;
```

让两个练习会话各自报告结果。data_lock_waits 两端的 THREAD_ID 要同 thread_id 对照；不要把连接号或操作系统线程号当作它。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-functions.html)

### 只观察两个已知练习线程之间的数据锁等待 · 只读观察

```text
SELECT REQUESTING_THREAD_ID, BLOCKING_THREAD_ID
FROM performance_schema.data_lock_waits
WHERE REQUESTING_THREAD_ID IN (62, 63)
  AND BLOCKING_THREAD_ID IN (62, 63);
```

62、63 是虚构编号。仅在隔离练习实例，把两处数字都替换为练习双方本次登记的线程号，再由已获准的观察会话查询。左列申请锁，右列阻塞它；零行只描述这次采样。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-data-lock-waits-table.html)

## 异步复制通道

### 在已核对的源端取一个 binlog 检查点 · 只读观察

```text
SHOW BINARY LOG STATUS\G
```

在启用 binlog 且已有相应观察权限的练习源端查看 File、Position 与 Executed_Gtid_Set。位置要连同文件名记录，不是事务数；旧资料的 SHOW MASTER STATUS 在 8.4 已移除。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/show-binary-log-status.html)

### 在单通道副本竖读接收、应用和延迟字段 · 只读观察

```text
SHOW REPLICA STATUS\G
```

在已获复制观察权限的练习副本上，先分别看 Replica_IO_Running（receiver）和 Replica_SQL_Running（applier），再对照接收与执行位置及错误。Seconds_Behind_Source 的 NULL 表示未定义，0 也不证明与源一致。8.4 已移除旧 SHOW SLAVE STATUS。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/show-replica-status.html)

### 单看默认通道的 receiver 是否连上、收过哪些 GTID · 只读观察

```text
SELECT SERVICE_STATE, RECEIVED_TRANSACTION_SET, LAST_ERROR_NUMBER
FROM performance_schema.replication_connection_status
WHERE CHANNEL_NAME = '';
```

空通道名表示默认通道。SERVICE_STATE 的 ON、OFF、CONNECTING 区分接收侧状态；接收集里有标识不等于事务已应用，也不意味着应用侧正常。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-replication-connection-status-table.html)

### 按 worker 检查默认通道的应用侧状态和最近错误号 · 只读观察

```text
SELECT WORKER_ID, SERVICE_STATE, LAST_ERROR_NUMBER
FROM performance_schema.replication_applier_status_by_worker
WHERE CHANNEL_NAME = ''
ORDER BY WORKER_ID;
```

针对并行应用练习：协调线程分派事务，worker 执行。非零错误号是该 worker 最近一次导致其停止的错误线索；结合当前状态判断，不把单个 worker 的结果代替整个通道。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-replication-applier-status-by-worker-table.html)

## 检查点与只读保护

### 读当前服务器的全局已执行 GTID 集合 · 只读观察

```text
SELECT @@GLOBAL.gtid_executed AS executed;
```

这不是接收线程的队列，也不限于一个复制通道。把结果与采样时刻、实例角色一起记录；区间里可能有空洞，不要把最大编号当完成进度。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/replication-options-gtids.html#sysvar_gtid_executed)

### 判断副本是否已经覆盖一份源端检查点 · 只读观察

```text
SELECT GTID_SUBSET('00000000-0000-4000-8000-000000000008:1-8',
                   @@GLOBAL.gtid_executed) AS covered;
```

第一项是虚构练习源的无标签 GTID 检查点，第二项是本练习副本的执行集。1 表示检查点是子集，0 表示不全覆盖；不能据此推断之后的新提交或两边的表内容完全一致。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/gtid-functions.html)

### 读取副本的两层只读保护，不更改策略 · 只读观察

```text
SELECT @@GLOBAL.read_only, @@GLOBAL.super_read_only;
```

这两项限制客户端写入持久数据，super_read_only 更严；复制应用线程仍可写入源端变更。读数不是数据冻结、复制追平或已拥有独立备份的证据。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/server-system-variables.html#sysvar_read_only)

## 专用教学表的小范围写入

### 在空的教学表添加一条记录 · 写入变更

```text
INSERT INTO lab.learning_notes (note_id, title) VALUES (701, 'first review');
```

仅用于自己的隔离练习表，假设 note_id 为主键、701 未被使用。显式写列名；这是实际写入，autocommit 开启且未显式开始事务时成功即提交。主键冲突时应先核对已有数据。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/insert.html)

### 按唯一主键与预期旧值修改一行 · 写入变更

```text
UPDATE lab.learning_notes SET title = 'second review' WHERE note_id = 701 AND title = 'first review';
```

仅用于获准的隔离练习表，先 SELECT 核实主键和旧值。条件不满足可能影响零行；不要去掉 WHERE 来处理零行。是否已提交取决于当前事务。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/update.html)

### 在专用连接演练事务撤销 · 写入变更

```text
START TRANSACTION;
UPDATE lab.learning_notes SET title = 'draft' WHERE note_id = 701 AND title = 'first review';
ROLLBACK;
```

限空闲连接上的 InnoDB 教学表，无触发器或外部副作用，不含 DDL。事务中 UPDATE 是真实写入，可持锁；ROLLBACK 只撤销本事务未提交的修改，不能撤销其他会话或已经提交的语句。

[官方参考](https://dev.mysql.com/doc/refman/8.4/en/commit.html)
