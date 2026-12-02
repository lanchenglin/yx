import type { Course } from '../types.js';

const docs = 'https://redis.io/docs/latest/';
const cmd = `${docs}commands/`;

export default {
  id: 'redis', title: 'Redis：从一个键查到实例状态',
  intro: '回放固定为 Redis Open Source 7.2 教学主节点、/run/academy/redis.sock、DB 0。题中的命令是 Redis 会话语句，样件、计数和终端输出均为合成材料，不建立连接。单键命令查 DB 0 的键；INFO 和慢日志描述实例，不按当前数据库隔离。',
  lessons: [
    {
      id: 'redis-key-shape', title: '先认类型，再读字段和剩余寿命',
      goal: '在不取整份数据的前提下，分别回答键是否存在、是什么类型、还有多久过期。',
      notes: [
        '对一个已知键，EXISTS 返回 0 或 1；TYPE 返回类型，键不存在时为 none。GET 读字符串；HGET 从 hash 取一个指定字段，字段或键不存在都可能返回 nil。',
        'TTL 用秒，PTTL 用毫秒。从 Redis 2.8 开始，-1 表示键存在但未设过期，-2 表示键不存在。2.6 及更早版本的 TTL 用 -1 同时表示这两种情况。读取之间状态也可能变化。',
      ],
      sources: [
        { label: 'EXISTS：按键计存在数', url: `${cmd}exists/` },
        { label: 'TYPE：类型与 none', url: `${cmd}type/` },
        { label: 'GET：字符串值', url: `${cmd}get/` },
        { label: 'HGET：单字段及空回复', url: `${cmd}hget/` },
        { label: 'TTL：秒与 2.8 的返回值变化', url: `${cmd}ttl/` },
        { label: 'PTTL：毫秒', url: `${cmd}pttl/` },
      ],
      questions: [
        {
          id: 'redis-one-field', kind: 'command', stem: 'TYPE academy:catalog 已返回 hash。只需核对公开样件的 edition 字段，应发送哪条？',
          choices: [
            ['TYPE academy:catalog', '适合选择读命令前确认类型；它只返回 hash，不包含 edition 的值。'],
            ['HGET academy:catalog edition', '按键和字段定位到一个值，不读取其他字段。'],
            ['GET academy:catalog', '适合读取字符串样件，对本题的 hash 会返回类型错误。'],
            ['EXISTS academy:catalog', '适合判断键当前是否存在，不区分该 hash 里有无 edition。'],
          ], answer: 1,
        },
        {
          id: 'redis-ttl-signs', kind: 'output', stem: '在这份 7.2 回放中，两次查询各自说明了什么？',
          evidence: '合成终端 · DB 0\n> TTL academy:catalog\n(integer) -1\n> TTL academy:draft\n(integer) -2',
          choices: [
            ['catalog 缺失，draft 未设过期', '缺失与无期限是排查缓存时都要记录的状态，但从 2.8 起分别对应 -2 和 -1，次序恰好相反。'],
            ['两个都是距到期的毫秒数', '需要毫秒精度时用 PTTL；负的哨兵值不是负时长，TTL 的普通时长单位也是秒。'],
            ['catalog 当时存在且未设过期，draft 在查询时不存在', '这是 2.8 起两个哨兵各自的含义；无法据此判断 draft 是过期、从未创建，还是已被移除。'],
            ['应按旧版规则把两次结果都标为原因不明', '分析 2.6 或更早记录时，确实不能只凭 -1 区分两种情况，但题中服务端是 7.2。'],
          ], answer: 2,
        },
        {
          id: 'redis-nil-followup', kind: 'case', stem: 'HGET academy:catalog edition 返回 nil。样件在两次读取间保持不变；只想区分「键不存在」与「hash 存在但没有这个字段」。选哪条最直接？',
          choices: [
            ['EXISTS academy:catalog', '单键返回 0 表示键不存在；1 配合之前的 nil，支持键存在而字段缺失。若键可能变化，两次读不能视作原子结论。'],
            ['再做一次同样的 HGET', '重读可确认字段值后来是否出现，但两种缺失状态仍同样返回 nil。'],
            ['GET academy:label', '这是检查另一条字符串样件内容的办法；它不观察 catalog 键。'],
            ['INFO stats', '适合观察实例累计访问统计，不提供某个键或某个字段的存在性。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'redis-cursor', title: '读懂 SCAN 回放：空页不是终点',
      goal: '用服务端游标判断一次迭代的起止，解释 COUNT、重复项和非快照边界。',
      notes: [
        'SCAN 自 2.8.0 可用。这里仅解读专用小型教学 DB 里预先合成的几页，不对任何实例做遍历。一次完整迭代以 0 开始，每次接回上次返回的游标，返回 0 才结束。游标不是页号。',
        'MATCH 过滤返回的键，不是权限或资源消耗边界。COUNT 是工作量提示，不保证页长；允许空页、允许重复。整个迭代期间持续存在的匹配键至少会出现一次，期间新增、删除的键不保证。',
      ],
      sources: [{ label: 'SCAN：完整迭代、保证、MATCH 与 COUNT', url: `${cmd}scan/` }],
      questions: [
        {
          id: 'redis-next-cursor', kind: 'output', stem: '审核回放记录，只核对下一页的输入游标。记录员应填哪一个？',
          evidence: '合成终端 · 仅解读已录制页\n> SCAN 0 MATCH academy:demo:* COUNT 4\n1) "12"\n2) (empty array)',
          choices: [
            ['0', '输入 0 用于开始新一轮；空数组可以出现在中途，返回游标并非 0。'],
            ['4', '4 是这次调用的 COUNT 提示值，适合说明工作量设定，不是续页位置。'],
            ['1', '手工页号可用于给回放截图编号，但 Redis 的游标不能用第几页来推算。'],
            ['12', '第一项是服务端交回的游标，应原样接续；第二项只说明这页没有返回匹配键。'],
          ], answer: 3,
        },
        {
          id: 'redis-completion', kind: 'case', stem: '录制的最后一页返回游标 0，同时带回一个键。清单收尾时应如何处理？',
          choices: [
            ['先处理该页键并去重，再结束本轮', '返回 0 表示迭代结束，不代表本页没有数据；各页键可能重复。'],
            ['只记录游标，忽略本页所有键', '仅审计游标链时可以只存游标；生成键清单还得处理末页的结果。'],
            ['再从 0 开一轮，把新一轮算作本轮续页', '从 0 开始适合独立的新一次巡检，不是结束页之后的续页。'],
            ['等页内凑足 COUNT 个再承认完成', 'COUNT 适合描述每次迭代的工作量提示；完整性以返回游标判定，不以页长判定。'],
          ], answer: 0,
        },
        {
          id: 'redis-scan-consistency', kind: 'case', stem: '两页之间样件有增删。交接人想把一轮去重后的结果当作「10:00 整 DB 0 的精确快照」。应怎样描述这份材料？',
          choices: [
            ['去重后的数量就是 10:00 的精确键数', '去重适合消除重复计数，却不能把跨时间取得的键变成同一时点的数据。'],
            ['COUNT 增大即可把多页变成一致快照', '调整 COUNT 可以改变每次迭代的工作量，并不提供并发修改隔离。'],
            ['这是跨时间的迭代清单，不是快照；变动过的键可能出现也可能不出现', '只有全程持续存在且匹配的键保证返回；去重不改变这个保证。'],
            ['用 MATCH 前缀证明结果覆盖了整个 DB', 'MATCH 适合限定返回的名字，不返回其他前缀，更不代表具备全库审计证据。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'redis-info-sections', title: '把内存、命中计数和复制状态分开',
      goal: '按问题挑选 INFO 小节，区分当前量与累计量，用两次采样计算指定窗口的命中比例。',
      notes: [
        'INFO server 的 redis_version 是服务端版本，不是 redis-cli 的版本。INFO memory 的 used_memory 是分配器为 Redis 分配的字节数；used_memory_rss 是操作系统所见的常驻内存，不等于键值有效载荷。',
        'INFO stats 的 keyspace_hits / keyspace_misses 是累计查找计数；同一实例、无重置时用增量算窗口比例。INFO replication 用于角色与复制链路。字段随角色和版本而变：未知字段可忽略，缺字段不当作数值零。',
      ],
      sources: [{ label: 'INFO：server、memory、stats、replication 章节与字段兼容性', url: `${cmd}info/` }],
      questions: [
        {
          id: 'redis-memory-select', kind: 'command', stem: '要比较分配器字节数和操作系统所见常驻量，不取键值或客户端清单。选哪个小节？',
          choices: [
            ['INFO server', '适合核对 redis_version 和运行时间，不提供这对内存指标。'],
            ['INFO replication', '适合确认主从角色、链路或偏移，不报告分配器和 RSS 的比较。'],
            ['INFO stats', '适合看命中、未命中等累计统计；本题两个当前量都在 memory 小节。'],
            ['INFO memory', '从同一小节取 used_memory 和 used_memory_rss；二者口径不同，差值本身不能证明泄漏。'],
          ], answer: 3,
        },
        {
          id: 'redis-window-hit-rate', kind: 'output', stem: '同一实例未重启，计数未重置。10:00 至 10:05 的键查找命中率是多少？',
          evidence: '合成终端 · 两次 INFO stats 摘要\n时间    keyspace_hits  keyspace_misses\n10:00   900            100\n10:05   930            120',
          choices: [
            ['约 89%（930 / 1050）', '这是第二个采样点的累计比例，适合看累计历史，不是两个采样点之间的比例。'],
            ['60%（30 / 50）', '窗口增加 30 次命中、20 次未命中，因此窗口比例是 30 / (30 + 20)。若两项均无增量则无比例可算。'],
            ['40%（20 / 50）', '这个分子是新增未命中数，算出的是窗口未命中率。'],
            ['90%（900 / 1000）', '这是窗口起点的累计命中率，适合描述起始基线。'],
          ], answer: 1,
        },
        {
          id: 'redis-version-field', kind: 'case', stem: '采集模板要求 master_link_status，但教学主节点的 INFO replication 只显示 role:master、connected_slaves:1 等字段。应怎样记录？',
          choices: [
            ['把缺失填为 down', 'down 是副本侧观察到与主节点链路中断时才有意义的值，不是缺字段的默认值。'],
            ['把 connected_slaves:1 当作副本已追平的证明', '这个计数适合记录当前连接的副本数；追赶进度需另看偏移等证据。'],
            ['记录角色为主；该链路字段适用于副本侧，同时核对服务端版本与字段说明', '先看角色和字段适用范围，再处理版本差异；不把采集缺项转换为告警结论。'],
            ['用 redis-cli 的版本号代替服务器版本', '客户端版本可用于检查本机 CLI 选项，服务器字段应参照 INFO server 的 redis_version。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'redis-slowlog', title: '慢日志测量的是哪段时间？',
      goal: '只用条数和合成耗时摘要解释服务端执行时间，避免披露参数或把网络等待归给 Redis 执行。',
      notes: [
        'SLOWLOG LEN 返回当前保留条数，受慢日志阈值和最大长度影响；不是自启动以来所有慢请求的总数。已达容量时新条目可能替换旧条目。',
        '慢日志耗时单位为微秒，只计命令执行，不计与客户端通信等 I/O。慢日志详情可能含命令参数和客户端信息；此处只读预先合成的条数与耗时摘要，不展示原始条目。',
      ],
      sources: [
        { label: 'SLOWLOG LEN：当前长度与保留上限', url: `${cmd}slowlog-len/` },
        { label: 'SLOWLOG GET：执行耗时、单位与条目字段', url: `${cmd}slowlog-get/` },
      ],
      questions: [
        {
          id: 'redis-slowlog-count', kind: 'command', stem: '交接单只允许写「当前保留几条慢日志」，不需要命令参数。选什么？',
          choices: [
            ['SLOWLOG LEN', '只返回保留条数，不取任一条目的参数；它不是指定时间窗的新事件数。'],
            ['INFO stats', '可写入实例级操作计数和命中率摘要，但不能替代慢日志保留条数。'],
            ['INFO memory', '可核对分配与 RSS；内存字节数不能换算为当前慢日志条目数。'],
            ['HLEN academy:catalog', '可无须读取值就计算一个 hash 的字段数；这个样件不是实例的慢日志。'],
          ], answer: 0,
        },
        {
          id: 'redis-slow-time', kind: 'output', stem: '同一个合成请求有两种计时。仅据这些值能写下哪项结论？',
          evidence: '合成终端 · 已关联的耗时摘要（无原始条目）\n慢日志执行耗时：7500 µs\n客户端端到端：42 ms',
          choices: [
            ['服务端执行耗时为 42 ms', '42 ms 适合描述客户端体验，但范围比慢日志测量的执行阶段大。'],
            ['慢日志显示 7.5 秒', '秒适合报告长任务；7500 微秒折合 0.0075 秒，而非 7.5 秒。'],
            ['网络耗时恰为 34.5 ms', '网络耗时需独立的链路测量；两者差值还可能含客户端等待等其他开销。'],
            ['慢日志覆盖其中 7.5 ms 的执行时间；其余耗时无法单凭此摘要定位', '微秒换算后两个口径并不冲突；端到端较慢并不等于服务端执行了 42 ms。'],
          ], answer: 3,
        },
        {
          id: 'redis-retention-cap', kind: 'case', stem: '已知保留上限为 8，前后两次 SLOWLOG LEN 都为 8，中间没有重启。能否据此报告「这段时间没有新增慢命令」？',
          choices: [
            ['能，因为 LEN 差值为 0', '差值适合无重置的累计计数；LEN 是有上限的当前长度，不是累计计数。'],
            ['不能；只能记录两个采样点都已达到保留上限', '新增条目可能顶掉旧条目而保持长度为 8。需要另经授权的时间窗统计，不能从长度判断新增量。'],
            ['能，因为没有重启就不会更换条目', '重启与否可帮助判断某些统计是否连续，但正常运行中也会发生容量替换。'],
            ['不能，但可以把 8 当作当前执行时长阈值', '应另查已授权记录中的时间阈值；8 是条数上限，不是微秒数。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'redis-durability', title: '副本在线，不等于有昨天的备份',
      goal: '区分 RDB、AOF、本地持久化状态和异步复制，明确恢复到某时点还缺哪些证据。',
      notes: [
        'RDB 保存某一时点的数据集；AOF 记录写操作供重放，耐久程度与同步策略有关。INFO persistence 中的最近保存状态属于本机进程视角，不表示另处留有可用历史副本。',
        'Redis 默认异步复制；主节点上的逻辑错误也可能传播给副本。INFO replication 的连接、偏移等适合评估复制，不证明备份保留、可读性或实际恢复结果。',
      ],
      sources: [
        { label: 'Redis 持久化：RDB、AOF 与备份', url: `${docs}operate/oss_and_stack/management/persistence/` },
        { label: 'Redis 复制：异步传播与边界', url: `${docs}operate/oss_and_stack/management/replication/` },
        { label: 'INFO：persistence 与 replication 各自的观测项', url: `${cmd}info/` },
      ],
      questions: [
        {
          id: 'redis-local-persistence', kind: 'command', stem: '只确认教学主节点报告的 AOF 是否启用、上次后台 RDB 保存状态是什么，不触发新的保存。读哪一项？',
          choices: [
            ['INFO replication', '适合确定角色、连接副本和复制进度；不是本机 AOF/RDB 作业状态。'],
            ['INFO stats', '适合盘点命中、未命中和命令等计数，但不列本题的持久化状态字段。'],
            ['INFO persistence', '在 persistence 中核对 aof_enabled 和 rdb_last_bgsave_status；读取本身不会发起保存。'],
            ['INFO memory', '适合核对 Redis 当前分配和驻留的内存量；不能借此判断落盘策略。'],
          ], answer: 2,
        },
        {
          id: 'redis-durable-evidence', kind: 'output', stem: '以下为同一实例的两个小节。根据这份回放，哪项结论有证据？',
          evidence: '合成终端 · INFO 节选\n# Persistence\naof_enabled:0\nrdb_last_bgsave_status:ok\n# Replication\nrole:master\nconnected_slaves:1',
          choices: [
            ['主节点报告 AOF 未启用、后台保存状态为 ok，采样时连接了一个副本', '逐项对应采样字段；不能据此承诺副本无延迟、保存时间足够新或已有可恢复的异地备份。'],
            ['每次写入都已同步到副本', '确认某次写入的复制进度需要额外证据；默认异步，连接数不是写入确认。'],
            ['已经确认昨天的 RDB 保留且可恢复', '历史恢复需要对应日期的独立备份目录和恢复验证；最近状态 ok 不覆盖这两件事。'],
            ['最近一次写入已经由 AOF 同步到磁盘', '启用 AOF 时还需结合具体同步策略评估；此处 aof_enabled 明确为 0。'],
          ], answer: 0,
        },
        {
          id: 'redis-recovery-proof', kind: 'case', stem: '业务要证明能找回昨天 09:00 的状态，今天的错误写入已同步到副本。应向备份负责人索取什么？',
          choices: [
            ['当前副本链路在线的摘要', '适合证明当前复制连通；已传播错误的副本不等于昨天状态的独立副本。'],
            ['当前内存占用和 RSS', '适合恢复容量规划，不证明存在指定时间点的历史数据。'],
            ['当前 AOF 已启用的布尔值', '可用于盘点今天的持久化机制；单个开关不能证明历史文件范围或目标时间点可恢复。'],
            ['覆盖目标时点的独立备份与保留记录，以及对应的隔离恢复验收证据', '要对齐可恢复时间范围，确认材料可用且恢复结果满足业务校验；本题只审阅证据，不操作服务。'],
          ], answer: 3,
        },
      ],
    },
  ],
} satisfies Course;
