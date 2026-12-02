import type { Course } from "../types.js";

const manual = "https://dev.mysql.com/doc/refman/8.4/en/";
const source = (label: string, page: string) => ({
  label: `MySQL 8.4：${label}`,
  url: `${manual}${page}.html`,
});

export default {
  id: "mysql",
  title: "MySQL：从一张表读到源与副本",
  intro:
    "以 Oracle MySQL 8.4 LTS、InnoDB 和 mysql 命令行客户端为准。前半程查虚构练习库 lab 的工单表，后半程读一条异步复制通道的状态。所有行、编号、时刻和终端摘录都是模拟材料；不连接实例，不要求任何生产数据、账号或配置变更。",
  lessons: [
    {
      id: "schema",
      title: "查表之前，分清库、表和列",
      goal: "确认服务端版本与默认库；即使没有默认库，也能用限定名读出练习表的结构。",
      notes: [
        "把 lab.tickets 分两段读：lab 是数据库（schema），tickets 是库内的表；列是每行都遵守的字段定义。mysql --version 查本机客户端，SELECT VERSION() 查当前连接的服务端。",
        "DATABASE() 返回本连接的默认库名，未选择时是 NULL。USE lab 只改变本连接对未限定表名的解析，不新建库，不更换服务器，也不授予权限。",
        "本课工单号 ticket_id 是主键；queue 是队列，priority 数字越大越紧急，closed_at 为 NULL 表示未关闭。SHOW TABLES FROM lab 查表名，SHOW COLUMNS FROM lab.tickets 查列定义，都不取业务行。",
      ],
      sources: [
        source("VERSION() 与 DATABASE()", "information-functions"),
        source("选择默认库", "use"),
        source("列出库中的表", "show-tables"),
        source("读取列定义", "show-columns"),
      ],
      questions: [
        {
          id: "database-null",
          kind: "output",
          stem: "这条查询成功返回一行。仅凭这一行，可以确认什么？",
          evidence:
            "模拟输出：SELECT VERSION() AS server_version, DATABASE() AS default_db;\nserver_version | default_db\n8.4.2          | NULL",
          choices: [
            [
              "本机 mysql 客户端是 8.4.2",
              "VERSION() 是服务端函数，客户端可能是其他版本。",
            ],
            [
              "已连接到 8.4.2 服务端，本会话还没有默认库",
              "服务端回答了查询；NULL 描述库的选择状态，不是连接错误。",
            ],
            [
              "这个实例中没有数据库",
              "未选择与不存在不同；结果没有枚举任何库。",
            ],
            [
              "lab.tickets 一行也没有",
              "查询没有引用 tickets，不能据此判断它的行数。",
            ],
          ],
          answer: 1,
        },
        {
          id: "columns",
          kind: "command",
          stem: "不用切换默认库，只看 lab.tickets 各列的名称、类型和是否允许 NULL。选哪条？",
          choices: [
            ["SHOW TABLES FROM lab;", "结果是表名清单，不是指定表的列定义。"],
            ["SELECT DATABASE();", "只读默认库名称，不能描述任意一张表。"],
            [
              "SHOW INDEX FROM lab.tickets;",
              "每行描述一个索引组成部分，不是全表各列的定义。",
            ],
            [
              "SHOW COLUMNS FROM lab.tickets;",
              "限定名直接指出对象；Field、Type、Null 三列正好回答问题。",
            ],
          ],
          answer: 3,
        },
        {
          id: "use-scope",
          kind: "case",
          stem: "两条独立连接 A、B 原先都没有默认库。A 成功执行 USE lab 后，哪条交接说明准确？",
          choices: [
            [
              "A 可以用 tickets 指 lab.tickets；B 的默认库仍未选择",
              "USE 改本会话的名称解析；B 仍可用获准访问的限定名。",
            ],
            ["两条连接现在都默认使用 lab", "连接不共享默认数据库的选择。"],
            [
              "A 会自动连到一台名叫 lab 的主机",
              "改变的是现有连接中的默认库，不是连接目标。",
            ],
            [
              "B 现在失去了对 lab 的访问资格",
              "默认库与访问权限是两回事，A 的选择不修改 B 的权限。",
            ],
          ],
          answer: 0,
        },
      ],
    },
    {
      id: "filter-sort",
      title: "把“最紧急的两张未结单”写成查询",
      goal: "先筛出候选行，再用主键打破同优先级的平局，最后限制结果行数。",
      notes: [
        "SELECT 后写要显示的列，FROM 指明表，WHERE 按条件筛行。SQL 的 NULL 表示缺值；判断未填写的关闭时间要用 IS NULL，而不是 = NULL。",
        "ORDER BY priority DESC, ticket_id DESC 先按优先级从大到小，同级再按唯一工单号从大到小。LIMIT 2 只取这一顺序的前两行；没有完整排序规则时不能靠表格原来的显示顺序破局。",
      ],
      sources: [
        source("SELECT 子句", "select"),
        source("NULL 的比较", "working-with-null"),
        source("LIMIT 与并列排序键", "limit-optimization"),
      ],
      questions: [
        {
          id: "null-filter",
          kind: "command",
          stem: "要同时满足“属于 blue 队列”和“未关闭”，WHERE 后应接哪个条件？",
          choices: [
            [
              "queue = 'blue' OR closed_at IS NULL",
              "OR 也会放行其他队列的未结单，以及 blue 的已结单。",
            ],
            [
              "queue = 'blue' AND closed_at = NULL",
              "= NULL 的比较结果是未知，不会在 WHERE 中当成真。",
            ],
            [
              "queue = 'blue' AND closed_at IS NULL",
              "AND 要求两项都成立；IS NULL 直接检验缺失的关闭时间。",
            ],
            [
              "queue = 'blue' AND closed_at IS NOT NULL",
              "这筛出已经有关闭时间的 blue 工单。",
            ],
          ],
          answer: 2,
        },
        {
          id: "top-two",
          kind: "output",
          stem: "在以下全部样本中筛 blue 未结单，按 priority DESC, ticket_id DESC 排序再 LIMIT 2，依次返回哪两个号？",
          evidence:
            "模拟表：lab.tickets\nticket_id | queue | priority | closed_at\n101       | blue  | 2        | NULL\n102       | amber | 3        | NULL\n103       | blue  | 3        | NULL\n104       | blue  | 3        | NULL\n105       | blue  | 4        | 2025-05-08 09:00:00\n106       | amber | 2        | 2025-05-08 10:00:00",
          choices: [
            [
              "104，103",
              "候选是 101、103、104；两个优先级 3 先于 101，其中 104 号较大。",
            ],
            [
              "105，104",
              "105 优先级虽高，但 closed_at 非空，在排序前已被排除。",
            ],
            ["103，104", "两个都是优先级 3，但第二把排序键是工单号降序。"],
            ["104，101", "103 也未关闭且比 101 优先级高，不应被挤出前两名。"],
          ],
          answer: 0,
        },
        {
          id: "tie-break",
          kind: "case",
          stem: "报表只写 ORDER BY priority DESC LIMIT 2。第三张工单也升到相同的最高优先级。要固定选择同级中编号最大的两张，应如何改？",
          choices: [
            ["只把 LIMIT 改成 3", "这会改变数量，仍未定义同级内的顺序。"],
            ["只在 SELECT 列表里加 ticket_id", "显示编号不等于按编号排序。"],
            [
              "只按 ticket_id DESC 排序",
              "会丢掉优先级这条首要规则，较新的低优先级单可能排到前面。",
            ],
            [
              "改为 ORDER BY priority DESC, ticket_id DESC LIMIT 2",
              "主键唯一，因此给定相同数据时，并列工单也有明确先后。",
            ],
          ],
          answer: 3,
        },
      ],
    },
    {
      id: "aggregate",
      title: "从工单明细算出队列小计",
      goal: "区分行过滤与组过滤，读懂 COUNT(*)、COUNT(列) 及其差值。",
      notes: [
        "WHERE 先筛输入行；GROUP BY queue 把剩下的行分组；COUNT(*) 统计组内所有行，COUNT(closed_at) 只数该列非 NULL 的行。两者之差在这张表中就是未结数。",
        "HAVING 在分组后筛选整组，例如 HAVING COUNT(*) >= 2。不要把组的大小误当作某一行的属性。只需要队列和计数时，不必返回单张工单。",
        "如果要让没有工单的队列也出现，从队列清单 lab.queues 出发，按队列名 LEFT JOIN 工单表。未匹配时右表各列补 NULL；COUNT(t.ticket_id) 不数这条补位行，而 COUNT(*) 会数。",
      ],
      sources: [
        source("COUNT 等聚合函数", "aggregate-functions"),
        source("WHERE、GROUP BY 与 HAVING", "select"),
        source("外连接与未匹配行", "join"),
      ],
      questions: [
        {
          id: "count-null",
          kind: "output",
          stem: "按队列分组后得到如下计数。blue 队列的未结工单数是多少？",
          evidence:
            "模拟输出：按 queue 分组\nqueue | COUNT(*) | COUNT(closed_at)\namber | 2        | 1\nblue  | 4        | 1",
          choices: [
            ["1", "这是 blue 的非空关闭时间数，即已结数。"],
            ["4", "这是 blue 的总数，其中包括那张已结单。"],
            ["3", "blue 的四行里一行有关闭时间，剩下三行为 NULL。"],
            ["6", "这是两个队列合起来的总数，不是 blue 的未结数。"],
          ],
          answer: 2,
        },
        {
          id: "having",
          kind: "command",
          stem: "统计每个队列优先级至少为 3 的工单数，只显示该计数至少为 2 的队列。SELECT queue, COUNT(*) FROM lab.tickets 后接哪段？",
          choices: [
            [
              "GROUP BY queue HAVING COUNT(*) >= 2",
              "缺少优先级条件，低优先级行也参加了计数。",
            ],
            [
              "WHERE priority >= 3 GROUP BY queue HAVING COUNT(*) >= 2",
              "先过滤工单，再分队列计数，最后按组大小筛选。",
            ],
            [
              "WHERE priority >= 2 GROUP BY queue HAVING COUNT(*) >= 3",
              "把行的优先级门槛与组的数量门槛交换了。",
            ],
            [
              "WHERE priority >= 3 GROUP BY priority HAVING COUNT(*) >= 2",
              "按优先级而非队列分组；选择未分组的 queue 也不符合这里的聚合。",
            ],
          ],
          answer: 1,
        },
        {
          id: "empty-group",
          kind: "case",
          stem: "amber 有两张工单，都已有关闭时间。报表先 WHERE closed_at IS NULL，再 GROUP BY queue，不连接其他表。amber 会怎样显示？",
          choices: [
            [
              "仍显示一行，COUNT(*) 为 2",
              "两张工单都不满足 WHERE，不会被送入分组。",
            ],
            [
              "显示一行，COUNT(*) 为 NULL",
              "问题不是计数返回空值，而是没有剩余行能组成 amber 组。",
            ],
            [
              "自动补出一行 amber，计数为 0",
              "按输入行分组不会凭空补出缺少的队列。要显示零项，需另有队列清单等依据。",
            ],
            [
              "不显示 amber 这一组",
              "过滤后没有 amber 行，自然没有这个分组；缺一行不同于显示零。",
            ],
          ],
          answer: 3,
        },
      ],
    },
    {
      id: "index-plan",
      title: "索引定义和执行计划是两份证据",
      goal: "按 Seq_in_index 还原联合索引列序，分清候选索引、选用索引和估算行数。",
      notes: [
        "索引像按若干键排好的目录。SHOW INDEX 的 Key_name 相同且 Seq_in_index 为 1、2 的行，是同一索引的第一、第二列；不是两个独立索引。联合索引 (queue, priority) 可按最左前缀 queue 定位，再利用同队列内的 priority。",
        "用 EXPLAIN FORMAT=TRADITIONAL SELECT 看计划：possible_keys 是候选，key 是优化器选用的索引，rows 是 InnoDB 行数估计，不是实测耗时或返回数量。索引存在不等于某次查询一定选它。",
        "本课只预览简单 SELECT。EXPLAIN ANALYZE 不同：它会实际执行待分析的查询，才能报告实际行数、时间与循环次数。",
      ],
      sources: [
        source("SHOW INDEX 字段", "show-index"),
        source("联合索引的最左前缀", "multiple-column-indexes"),
        source("EXPLAIN 与 EXPLAIN ANALYZE", "explain"),
        source("传统执行计划的列", "explain-output"),
      ],
      questions: [
        {
          id: "index-order",
          kind: "output",
          stem: "这份 SHOW INDEX 摘录直接支持哪条描述？",
          evidence:
            "模拟输出：只摘录 idx_queue_priority 的两行\nKey_name           | Seq_in_index | Column_name\nidx_queue_priority | 1            | queue\nidx_queue_priority | 2            | priority",
          choices: [
            [
              "一个以 queue 为首列、priority 为第二列的联合索引",
              "Key_name 相同，Seq_in_index 指定组成列的位置。",
            ],
            [
              "两条各含一列且互不相关的索引",
              "两行共用同一索引名，行数不是索引个数。",
            ],
            [
              "一个以 priority 为最左列的联合索引",
              "priority 的位置是 2，而不是 1。",
            ],
            [
              "queue 在表中一定不能重复",
              "列序不能说明唯一性；即便联合键唯一，也不是要求首列单独唯一。",
            ],
          ],
          answer: 0,
        },
        {
          id: "plan-rows",
          kind: "output",
          stem: "在数据量较大的另一份模拟表上做普通 EXPLAIN。应如何记录结果？",
          evidence:
            "模拟计划摘录：WHERE queue = 'blue'\ntable   | type | possible_keys      | key                | rows\ntickets | ref  | idx_queue_priority | idx_queue_priority | 60",
          choices: [
            [
              "查询已经返回了 60 张 blue 工单",
              "输出来自 EXPLAIN，不是 SELECT 的结果；rows 也不是返回行数。",
            ],
            [
              "优化器选了 idx_queue_priority，估计该访问步骤需检查约 60 行",
              "key 与 rows 分别告诉我们计划使用哪个索引，以及预估的检查规模。",
            ],
            [
              "查询实际花了 60 毫秒",
              "rows 的单位是行，普通计划没有提供实测耗时。",
            ],
            [
              "idx_queue_priority 只是候选，选中的索引未知",
              "候选在 possible_keys，这里 key 也明确给出了选中的索引。",
            ],
          ],
          answer: 1,
        },
        {
          id: "plan-only",
          kind: "command",
          stem: "只想预览简单查询的表格计划，不执行该查询取得工单或实测数据。应选哪条？",
          choices: [
            [
              "SELECT ticket_id FROM lab.tickets WHERE queue = 'blue' LIMIT 2;",
              "这会执行查询并返回编号，而非展示计划。",
            ],
            [
              "SHOW INDEX FROM lab.tickets;",
              "能读出索引定义，但不能得知本次查询选用的访问路径。",
            ],
            [
              "EXPLAIN FORMAT=TRADITIONAL SELECT ticket_id FROM lab.tickets WHERE queue = 'blue';",
              "普通 EXPLAIN 给出此简单 SELECT 的估算计划，显式指定表格格式。",
            ],
            [
              "EXPLAIN ANALYZE SELECT ticket_id FROM lab.tickets WHERE queue = 'blue';",
              "虽然输出计划，但为取得实测信息会运行查询，不符合预览边界。",
            ],
          ],
          answer: 2,
        },
      ],
    },
    {
      id: "transactions",
      title: "两次读数是否属于同一笔事务？",
      goal: "在默认自动提交和显式只读事务之间画出边界；说明 REPEATABLE READ 下一致性读的快照起点。",
      notes: [
        "InnoDB 中，autocommit=1 且未显式开启事务时，成功的单条语句自行提交。在没有待办事务的练习会话中，START TRANSACTION READ ONLY 可开启一段只读事务；COMMIT 结束当前事务。READ ONLY 不是“已经执行过备份”。",
        "在 REPEATABLE READ、同一只读事务、普通非锁定 SELECT 的前提下，第一次一致性读建立快照，后续一致性读沿用它。单独的 START TRANSACTION READ ONLY 不等于立即取得快照。READ COMMITTED 下每次一致性读则有新快照。",
        "事务不是包住所有 SQL 的外壳：很多针对普通表的 DDL 会隐式提交。不要在已有事务中再发事务开始语句来尝试嵌套；先明确此前事务的结束点。",
      ],
      sources: [
        source("显式事务与 READ ONLY", "commit"),
        source("InnoDB 的自动提交", "innodb-autocommit-commit-rollback"),
        source("一致性非锁定读", "innodb-consistent-read"),
        source("隐式提交边界", "implicit-commit"),
      ],
      questions: [
        {
          id: "tx-mode",
          kind: "command",
          stem: "还没开始练习，先读出本连接的自动提交设置和会话隔离级别，不修改设置。哪条正合适？",
          choices: [
            [
              "SELECT @@GLOBAL.autocommit, @@GLOBAL.transaction_isolation;",
              "全局值不能代替当前连接的会话值。",
            ],
            [
              "SELECT CONNECTION_ID(), DATABASE();",
              "这两项是连接号和默认库名。",
            ],
            [
              "START TRANSACTION READ ONLY;",
              "会开启事务，不返回题目所要的两项设置。",
            ],
            [
              "SELECT @@SESSION.autocommit, @@SESSION.transaction_isolation;",
              "显式取会话作用域；这些是设置，不是“当前一定没有事务”的证明。",
            ],
          ],
          answer: 3,
        },
        {
          id: "first-read",
          kind: "output",
          stem: "练习中没有并发 DDL。A 的两次查询都是对同一 InnoDB 表的普通一致性读。第二次数到几行？",
          evidence:
            "模拟时间线：A 的隔离级别为 REPEATABLE READ\n09:00 A: START TRANSACTION READ ONLY;\n09:01 A: SELECT COUNT(*) FROM lab.tickets; → 6\n09:02 B: 新增一张工单的事务已提交\n09:03 A: SELECT COUNT(*) FROM lab.tickets; → ?（A 尚未提交）",
          choices: [
            [
              "6，仍使用第一次一致性读的快照",
              "B 在 A 的第一次读取之后才提交；A 仍在同一个只读事务中。",
            ],
            [
              "7，其他连接一提交，所有快照立即刷新",
              "这是把其他事务的提交误当成了 A 更换快照。",
            ],
            [
              "0，只读模式下不能读取持久表",
              "只读事务允许普通查询，并不把表变成空表。",
            ],
            [
              "一定要等 B 断开连接才有结果",
              "普通一致性读使用版本快照，B 是否断开并不决定 A 何时读。",
            ],
          ],
          answer: 0,
        },
        {
          id: "implicit",
          kind: "case",
          stem: "同事想把普通表的结构变更夹在一组业务语句中，理由是“只在最后显式提交，中途就不会有提交边界”。怎样纠正？",
          choices: [
            [
              "只要是同一个连接，所有语句天然就是一个事务",
              "连接可以先后承载多笔事务。",
            ],
            [
              "只有改动了多行才需要考虑事务边界",
              "边界由语句种类和事务控制等决定，而非影响行数。",
            ],
            [
              "许多 DDL 会隐式提交；应把结构变更单独规划，而不能假定整组可一起撤销",
              "操作普通表的许多结构变更会结束原事务，并非等到最后一个显式 COMMIT。",
            ],
            [
              "使用 InnoDB 就能把任意 DDL 当普通行变更处理",
              "事务型存储引擎并没有取消服务端的隐式提交规则。",
            ],
          ],
          answer: 2,
        },
      ],
    },
    {
      id: "lock-waits",
      title: "读懂谁在等谁，不猜是哪条 SQL",
      goal: "区分连接号与 Performance Schema 线程号，依据一条数据锁等待记录判断方向与观察边界。",
      notes: [
        "CONNECTION_ID() 是本连接的连接号，PS_CURRENT_THREAD_ID() 是本线程的 Performance Schema 编号。做关联时先认清列，不能拿一个命名空间里的数字代替另一个。",
        "data_lock_waits 的 REQUESTING_THREAD_ID 是申请锁而等待的一侧，BLOCKING_THREAD_ID 是阻塞它的一侧。等待边可以有多条；一条边不能证明死锁，也不能证明阻塞方此刻正执行哪条 SQL。",
        "两个练习会话先各自登记编号。另一个已获准的观察会话只看这两个练习线程之间的边；无需列出其他人的连接、语句正文或工单内容。空结果只是该时刻、该范围内未见数据锁等待。",
      ],
      sources: [
        source("连接号函数", "information-functions"),
        source("当前线程号", "performance-schema-functions"),
        source(
          "data_lock_waits 两端的标识",
          "performance-schema-data-lock-waits-table",
        ),
      ],
      questions: [
        {
          id: "session-ids",
          kind: "command",
          stem: "要让每个练习会话自行报告一对编号：先是本连接号，再是对应的 Performance Schema 线程号。选哪条？",
          choices: [
            [
              "SELECT DATABASE(), CONNECTION_ID();",
              "第一列是库名，第二列是连接号，缺少线程号。",
            ],
            [
              "SELECT CONNECTION_ID(), PS_CURRENT_THREAD_ID();",
              "两种编号都来自执行这条查询的当前会话，顺序与要求相符。",
            ],
            [
              "SELECT PS_CURRENT_THREAD_ID(), PS_CURRENT_THREAD_ID();",
              "同一个线程号读两次，不会得到连接号。",
            ],
            [
              "SELECT @@SESSION.autocommit, CONNECTION_ID();",
              "自动提交设置不是线程标识。",
            ],
          ],
          answer: 1,
        },
        {
          id: "wait-direction",
          kind: "output",
          stem: "以下是在隔离练习中同一时刻取得的记录。哪一项准确描述这条等待边？",
          evidence:
            "模拟登记：A 的连接号 12、线程号 62；B 的连接号 13、线程号 63\n模拟输出：performance_schema.data_lock_waits（已按练习线程过滤）\nREQUESTING_THREAD_ID | BLOCKING_THREAD_ID\n63                   | 62",
          choices: [
            ["A 在等 B，因为 A 的连接号较小", "等待方向与连接号的大小无关。"],
            [
              "连接号 63 在等连接号 62",
              "摘录给的是线程号，并非连接号；这里的连接号是 12、13。",
            ],
            [
              "A 与 B 互相等待，已经证明死锁",
              "这里只给出一个方向，没有反向依赖或完整等待环。",
            ],
            [
              "B 请求的锁受 A 阻塞；这行本身不含 A 的语句正文",
              "63 对应 B，62 对应 A；记录指明请求端与阻塞端，不提供 SQL 原文。",
            ],
          ],
          answer: 3,
        },
        {
          id: "no-edge",
          kind: "case",
          stem: "稍后，观察会话用同样的练习编号和过滤条件再次查询，返回零行。哪条结论没有越过证据？",
          choices: [
            [
              "采样时未见这两线程之间符合条件的数据锁等待",
              "锁等待随事务进展会出现或消失；这一视图和过滤条件都有观察范围。",
            ],
            ["这两次采样之间从未发生过等待", "当前快照不能补全中间的时间段。"],
            [
              "现在整台实例没有任何类型的锁等待",
              "查询只看指定的数据锁等待边，不覆盖其他线程或元数据锁等类型。",
            ],
            [
              "A 一定已经提交，且工单内容正确",
              "等待边消失的原因不唯一，也没有查询业务数据。",
            ],
          ],
          answer: 0,
        },
      ],
    },
    {
      id: "replication-path",
      title: "沿一笔提交走过 binlog 和 relay log",
      goal: "画出异步复制的接收、暂存、应用三步，把旧笔记的 MASTER/SLAVE 名称对应到 8.4。",
      notes: [
        "本课的“主从”指一个源（source）到一个副本（replica）的普通异步复制。源把可复制的变更记入二进制日志 binlog。源向客户端报告提交成功时，不以副本已收到或已应用为条件。",
        "副本的 receiver（I/O 接收线程）从源取事件并写入本地 relay log（中继日志）；applier（SQL 应用侧）从 relay log 应用事务。并行复制时由协调线程调度 worker 执行。接收快于应用时，已收到但未应用的部分会积压。",
        "在 mysql 客户端，\\G 代替分号发送语句并竖排每行的字段，不改变 SQL 的含义。8.4 源端查 SHOW BINARY LOG STATUS，副本端查 SHOW REPLICA STATUS。旧文中的 SHOW MASTER STATUS、SHOW SLAVE STATUS 已在 8.4 移除；不要当作可用别名。",
        "读旧截图时，Slave_IO_Running、Slave_SQL_Running、Seconds_Behind_Master 在 8.4 对应 Replica_IO_Running、Replica_SQL_Running、Seconds_Behind_Source。接收侧异常先看 Last_IO_Errno，应用侧异常先看 Last_SQL_Errno；最近一次错误不一定仍在发生，要对照线程当前状态。",
      ],
      sources: [
        source("复制的实现", "replication-implementation"),
        source("接收、协调与应用线程", "replication-threads"),
        source("副本的中继日志", "replica-logs-relaylog"),
        source("线程状态与最近错误字段", "show-replica-status"),
        source("8.4 移除的旧名称", "mysql-nutshell"),
        source("mysql 客户端的竖排终止符", "mysql-commands"),
      ],
      questions: [
        {
          id: "vertical-status",
          kind: "command",
          stem: "已经连接到练习副本，获准观察唯一的通道。要在 mysql 客户端竖排显示接收和应用状态，应输入什么？",
          choices: [
            [
              "SHOW BINARY LOG STATUS\\G",
              "它看当前服务器自己的 binlog 概况，不给这条入站复制通道的两端状态。",
            ],
            [
              "SHOW REPLICA STATUS;",
              "SQL 对了，但普通分号没有要求按字段竖排（本题客户端使用默认表格显示）。",
            ],
            [
              "SHOW REPLICA STATUS\\G",
              "8.4 的副本状态语句配合客户端大写 G 终止符，既选对对象又选对输出形式。",
            ],
            [
              "SHOW SLAVE STATUS\\G",
              "老稿中的副本语句已在 8.4 移除，不是应继续使用的同义写法。",
            ],
          ],
          answer: 2,
        },
        {
          id: "apply-stall",
          kind: "output",
          stem: "同一通道的两个样本中，源日志文件名未变。哪一段在推进，哪一段需要关注？",
          evidence:
            "模拟摘录：SHOW REPLICA STATUS\\G（同一个源 binlog 文件 binlog.000008）\n时刻   Replica_IO_Running  Replica_SQL_Running  Read_Source_Log_Pos  Exec_Source_Log_Pos\n10:00  Yes                 No                   820                  500\n10:01  Yes                 No                   990                  500",
          choices: [
            [
              "接收位置前进，应用侧未运行；应看应用侧错误和 worker 状态",
              "Read 是接收位置，Exec 是应用进度位置；状态和两次位置变化都指向同一分界。",
            ],
            [
              "应用比接收更快，已经追到位置 990",
              "990 是接收位置；执行位置仍是 500。",
            ],
            [
              "可以断言恰好有 490 笔未应用事务",
              "同文件位置的差是字节位置差，不是事务计数。",
            ],
            [
              "应该先认定源与副本之间完全断网",
              "接收状态为 Yes 且接收位置前进；现有证据首先指向应用侧。",
            ],
          ],
          answer: 0,
        },
        {
          id: "async-read",
          kind: "case",
          stem: "应用收到源端成功提交的回执，立刻到普通异步副本做一次全新读取，却没看到刚新增的练习单。哪一种解释符合该模式？",
          choices: [
            [
              "回执说明副本必已应用，所以只能是读坏了表",
              "异步回执不承诺副本应用完成，不能据此判定损坏。",
            ],
            [
              "源实际上是在等副本的 SELECT 完成才提交",
              "源提交与副本上这次业务读取没有这种等待关系。",
            ],
            [
              "receiver 一写入 relay log，该行就必然能被副本的普通查询看到",
              "relay log 是给应用侧消费的事件，不是表中已生效的行。",
            ],
            [
              "源已提交，但事件可能尚未收到，或已在 relay log 中尚未应用",
              "两段都可能滞后。需要读到本次写入时，应按业务新鲜度要求选择读取位置。",
            ],
          ],
          answer: 3,
        },
      ],
    },
    {
      id: "gtid",
      title: "用 GTID 集合区分收到和执行",
      goal: "判断已知源端事务集合是否被副本执行集覆盖，并说清这项判断不能证明什么。",
      notes: [
        "GTID 是事务标识，不是时间戳。以常见的无标签格式为例，来源 UUID:1-5 表示该来源的 1 至 5 号事务。比较时要连来源、区间和可能的空洞一起看；不是比较字符串，也不是只比最大编号。",
        "SHOW REPLICA STATUS 中，Retrieved_Gtid_Set 描述该通道已经接收过的 GTID（看见事务标识不代表已收完整笔事务）；Executed_Gtid_Set 对应本服务器的 @@GLOBAL.gtid_executed，并非只含这个通道。Auto_Position: 1 指使用 GTID 自动定位，不代表已经追平。",
        "取一个明确时刻的源端集合做检查点，GTID_SUBSET(检查点, 副本执行集) 为 1 才表示该集合被覆盖。这不是两端此刻完全相等，更不是逐表逐行的内容校验。",
      ],
      sources: [
        source("GTID 格式与集合", "replication-gtids-concepts"),
        source("自动定位", "replication-gtids-auto-positioning"),
        source("状态里的两个 GTID 集合", "show-replica-status"),
        source("GTID_SUBSET 的参数方向", "gtid-functions"),
      ],
      questions: [
        {
          id: "gtid-gap",
          kind: "output",
          stem: "这台并行应用的练习副本未要求按源顺序提交。S 是虚构源 UUID 的简写，不是 SQL 字面值。源端检查点是 S:1-8。副本的摘录说明什么？",
          evidence:
            "模拟摘录（GTID 集合略写）\nRetrieved_Gtid_Set: S:1-8\nExecuted_Gtid_Set: S:1-5:7-8\nAuto_Position: 1",
          choices: [
            [
              "最大编号都是 8，检查点已经完全覆盖",
              "执行集中的区间在 5 和 7 之间有空洞。",
            ],
            [
              "已接收到 S:6 的标识，但执行集尚不包含它",
              "接收集含 1 到 8，执行集独缺 6；自动定位不是已执行的证明。",
            ],
            ["副本还没收到事务 7 和 8 的标识", "接收集的 1-8 已包含 7 和 8。"],
            [
              "可以由此算出副本落后 1 秒",
              "少一个标识不等于慢一秒，集合没有提供耗时。",
            ],
          ],
          answer: 1,
        },
        {
          id: "subset-order",
          kind: "case",
          stem: "把源端 11:00 的非空检查点记为 C，副本当前全局执行集记为 E。只需证明“C 中每个 GTID 都在 E 中”，应要求哪个条件？",
          choices: [
            [
              "GTID_SUBSET(E, C) = 1",
              "方向相反；E 即使少了一笔也可能完全包含在 C 内。",
            ],
            [
              "E 和 C 的字符串长度相同",
              "长度相同的字符串可以表示不同来源或不同区间。",
            ],
            [
              "GTID_SUBSET(C, E) = 1",
              "函数检查第一个集合是否为第二个的子集；E 有额外事务也不妨碍覆盖。",
            ],
            [
              "Auto_Position 的值等于 1",
              "这说明协商起点的方式，不是给定检查点的包含关系。",
            ],
          ],
          answer: 2,
        },
        {
          id: "checkpoint-limit",
          kind: "case",
          stem: "11:02 确认 E 已覆盖源端 11:00 的检查点。源端一直可能有新的提交。报告应该写到哪一步为止？",
          choices: [
            [
              "副本执行集已覆盖这份检查点；之后的提交和逐行业务一致性需另外验证",
              "断言限定了时间、集合及其含义，没有把历史覆盖扩展成内容相等。",
            ],
            [
              "11:02 源上的每张表都与副本逐行相同",
              "GTID 集合并非数据内容的比较，源也可能已有新提交。",
            ],
            [
              "E 中不可能含有来自其他来源的 GTID",
              "E 是本机全局执行集；包含检查点并不排除其他事务。",
            ],
            [
              "副本已经持有可独立恢复的历史备份",
              "集合里是事务标识，不是备份文件，也没有验证恢复能力。",
            ],
          ],
          answer: 0,
        },
      ],
    },
    {
      id: "lag",
      title: "延迟读数为 NULL、0 或正在倒计时",
      goal: "把 Seconds_Behind_Source 与线程、检查点、配置延迟一起读，不把秒数当作一致性检测。",
      notes: [
        "Seconds_Behind_Source 是应用侧基于事件时间戳的延迟估计，不是对源端的实时逐笔核对。receiver 取数慢时，applier 追上已收到的事件也可能显示 0，源端仍可能有未送达事务。",
        "在 MySQL 8.4，applier 没运行，或 applier 已读尽 relay log 且 receiver 没运行，延迟可为 NULL（未定义）。不可把 NULL 改填成零；反过来，单凭 NULL 也不能判定网络故障。",
        "有意延迟应用的副本仍可接收事件。SQL_Delay 表示配置的最少延迟秒数；SQL_Remaining_Delay 在为指定延迟等待时给出剩余秒数，不处于这种等待时为 NULL。它和 Seconds_Behind_Source 不是同一字段。",
      ],
      sources: [
        source("Seconds_Behind_Source 的定义和限制", "show-replica-status"),
        source("延迟复制与等待倒计时", "replication-delayed"),
      ],
      questions: [
        {
          id: "lag-null",
          kind: "output",
          stem: "监控只摘出了这三项。哪条解释既符合 8.4 又不猜故障原因？",
          evidence:
            "模拟输出：SHOW REPLICA STATUS\\G\nReplica_IO_Running: Yes\nReplica_SQL_Running: No\nSeconds_Behind_Source: NULL",
          choices: [
            [
              "NULL 等同于 0 秒，可以记为同步",
              "NULL 不给出数值，更不代表一致。",
            ],
            [
              "NULL 是网络已经完全断开的专用标记",
              "本例 receiver 状态为 Yes；字段为 NULL 并不唯一指向网络。",
            ],
            [
              "已经确定是哪张表阻塞了应用线程",
              "这三个字段没有表名、锁等待边或具体错误。",
            ],
            [
              "应用侧未运行，此时延迟未定义；应进一步看应用侧状态与错误",
              "No 与 NULL 相符，但不能仅凭它们判定停止的原因。",
            ],
          ],
          answer: 3,
        },
        {
          id: "lag-zero",
          kind: "case",
          stem: "两个线程都显示 Yes，Seconds_Behind_Source 为 0。源端检查点包含事务 T，副本当时的接收集和执行集均不含 T。哪项能同时解释这些证据？",
          choices: [
            [
              "秒数与 GTID 一定矛盾，必须忽略检查点",
              "一个是估计，另一个描述特定事务是否在集合中，两者不等价。",
            ],
            [
              "应用侧可能追上了已经收到的部分，但 T 还未到达副本",
              "接收滞后时秒数仍可能为 0；要回答 T 是否执行，须看执行集。",
            ],
            [
              "Yes/Yes 说明所有源事务都已成功应用",
              "Yes 描述线程运行状态，不说明它们已接收和应用源上每笔事务。",
            ],
            [
              "0 说明 T 只差应用，肯定已经接收",
              "题给接收集不含 T，秒数不能替代接收证据。",
            ],
          ],
          answer: 1,
        },
        {
          id: "delayed",
          kind: "output",
          stem: "这是故意延迟应用的练习通道。300 和 42 分别说明什么？",
          evidence:
            "模拟状态摘录\nReplica_IO_Running: Yes\nReplica_SQL_Running: Yes\nSQL_Delay: 300\nSQL_Remaining_Delay: 42",
          choices: [
            [
              "每 300 秒才连接源一次，这次网络耗时 42 秒",
              "这两个字段描述应用延迟，不是连接周期和网络耗时。",
            ],
            [
              "relay log 中固定有 300 笔事务，已处理 42 笔",
              "两个值的单位都是秒，不是事务数。",
            ],
            [
              "配置了至少 300 秒的应用延迟，当前这次有意等待还剩约 42 秒",
              "倒计时说明当前在等待规定的延迟，不表示 42 秒后全通道一定追平。",
            ],
            [
              "副本能在未来任意时刻精确恢复 300 秒前的所有数据",
              "延迟是移动的时间差，不是保留、可反复选择的恢复点。",
            ],
          ],
          answer: 2,
        },
      ],
    },
    {
      id: "backup",
      title: "只读副本、热备份和恢复点不是一回事",
      goal: "按“能否分担读、是否留有旧状态、能否接续复制”三个问题评审备份与扩副本计划。",
      notes: [
        "read_only 和 super_read_only 用来约束来自客户端的持久数据写入，后者约束更严；它们不拦复制应用线程。只读副本依旧会随源变化，因此不是冻结的历史副本。",
        "热备份（在线备份）说的是备份采集时服务仍在运行，不等于“有一台热备副本”。可以从副本采集以减轻源的负担，但产物仍须一致、独立保留，并通过隔离恢复演练验证。",
        "把一致备份作为新副本的起点时，除了基线还要知道与其对应的 GTID 集合或日志坐标，并确认所需后续日志仍可用。要回到历史时刻，则需目标之前的可恢复基线以及从基线到目标连续可用的增量记录；在线副本的当前状态不能补上缺口。",
      ],
      sources: [
        source("read_only 与 super_read_only", "server-system-variables"),
        source("在线备份与时间点恢复", "backup-types"),
        source("从副本做备份", "replication-solutions-backups"),
        source(
          "源根据 GTID 确定要补发的事务",
          "replication-gtids-auto-positioning",
        ),
      ],
      questions: [
        {
          id: "readonly",
          kind: "output",
          stem: "两次查看的是同一台副本。为何开启只读保护，执行集仍在增长？",
          evidence:
            "模拟摘录（S 为同一来源 UUID）\n时刻   @@GLOBAL.read_only  @@GLOBAL.super_read_only  Executed_Gtid_Set\n12:00  1                   1                         S:1-21\n12:01  1                   1                         S:1-23",
          choices: [
            [
              "只读保护约束客户端写入，复制应用线程仍可应用源事务",
              "这正是可供普通客户端只读、同时持续接收更新的副本所需的行为。",
            ],
            [
              "两项都是 1 就应冻结所有数据，执行集增长必是坏表",
              "两个开关都不禁止复制线程的应用操作。",
            ],
            [
              "执行集增长意味着刚做了一份可恢复备份",
              "事务标识增长没有生成或验证备份产物。",
            ],
            [
              "执行集实际上只记录 receiver 收到的事务",
              "收到与执行是两个集合，不能互换。",
            ],
          ],
          answer: 0,
        },
        {
          id: "seed-evidence",
          kind: "case",
          stem: "计划用一次在线备份新增练习副本，不影响现有副本。本题只评审材料，不实施操作。哪份材料最能证明“起点明确且能接续”？",
          choices: [
            [
              "一份可读的表清单和当前线程数",
              "表名和线程数都没有给出可恢复的数据基线。",
            ],
            [
              "一张源端今天的最新坐标截图，未与备份对应",
              "截图时间与备份一致性边界无对应关系，不能证明从哪里接续。",
            ],
            [
              "现有副本的只读开关为 1，且估计延迟为 0",
              "这只能描述部分运行状态，不是备份基线或后续日志可用性的证据。",
            ],
            [
              "已在隔离环境验证的一致基线、与之对应的检查点，以及所需后续日志的保留记录",
              "基线回答从哪里开始，匹配的检查点说明接续边界，日志保留回答缺少的部分是否还有来源。",
            ],
          ],
          answer: 3,
        },
        {
          id: "past-state",
          kind: "case",
          stem: "09:15 源上的错误业务变更也传到了副本。13:00 才发现，目标是核验 09:14 的状态。哪种准备真正针对这个目标？",
          choices: [
            [
              "多保留一台无延迟副本，但不保留历史备份",
              "无延迟副本也可能已经应用了同一笔变更。",
            ],
            [
              "独立保留 09:14 之前的一致备份与接续到目标的日志，并有隔离恢复验证记录",
              "这些材料针对的是历史时点，而不是线上此刻是否可读；实际恢复应走单独的审批与演练流程。",
            ],
            [
              "只确认 13:00 副本响应查询很快",
              "响应速度不能说明是否保存了 09:14 的数据。",
            ],
            [
              "只依赖一台延迟五分钟且一直在应用的副本",
              "四小时后五分钟窗口早已过去；持续移动的延迟副本不保证留住目标时刻。",
            ],
          ],
          answer: 1,
        },
      ],
    },
  ],
} satisfies Course;
