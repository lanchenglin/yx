import type { CommandCard } from '../kubectl-reference.js';

const cmd = 'https://redis.io/docs/latest/commands/';
const cli = 'redis-cli -s /run/academy/redis.sock -n 0';
const marker = 'SET academy:handoff ready EX 60 NX';

export const redisReference: CommandCard[] = [
  {
    id: 'redis-ping', group: '确认目标', task: '确认固定教学 socket 当前能回答一个轻量请求',
    command: `${cli} PING`, effect: 'read',
    detail: '无参数通常返回 PONG。固定为本机教学实例与 DB 0；PONG 不校验样件内容、持久化或业务就绪。', source: `${cmd}ping/`,
  },
  {
    id: 'redis-server-version', group: '确认目标', task: '核对服务端版本而非本机客户端版本',
    command: `${cli} INFO server`, effect: 'read',
    detail: '在 server 小节读 redis_version。本套示例按 Redis Open Source 7.2 解读；只记录所需字段，不转发整段实例信息。', source: `${cmd}info/`,
  },
  {
    id: 'redis-exists', group: '已知教学键', task: '只判断这个样件键是否存在',
    command: `${cli} EXISTS academy:catalog`, effect: 'read',
    detail: '单个键在查询时存在返回 1，不存在返回 0；不读取值，不能区分类型，也不表示下次读取时仍存在。', source: `${cmd}exists/`,
  },
  {
    id: 'redis-type', group: '已知教学键', task: '确认应该用字符串命令还是 hash 命令',
    command: `${cli} TYPE academy:catalog`, effect: 'read',
    detail: '教学目录预期类型为 hash；string 用 GET，hash 可用 HGET 选字段。none 是键不存在，不是字符串内容。', source: `${cmd}type/`,
  },
  {
    id: 'redis-get', group: '已知教学键', task: '读取一个已知的小字符串样件',
    command: `${cli} GET academy:label`, effect: 'read',
    detail: '只取预置的公开教学标签；不存在返回空回复，非字符串返回类型错误。不要靠空回复与空字符串的终端外观推断二者相同。', source: `${cmd}get/`,
  },
  {
    id: 'redis-hget', group: '已知教学键', task: '只核对目录样件的一个字段',
    command: `${cli} HGET academy:catalog edition`, effect: 'read',
    detail: '只返回 edition，而非整份 hash；键缺失和字段缺失都可能得到空回复，若需区分再核对键是否存在。', source: `${cmd}hget/`,
  },
  {
    id: 'redis-hlen', group: '已知教学键', task: '核对 hash 的字段数，不取字段值',
    command: `${cli} HLEN academy:catalog`, effect: 'read',
    detail: '结果是一个 hash 的字段数，不是数据库的键数；不存在返回 0，类型不符则报错。', source: `${cmd}hlen/`,
  },
  {
    id: 'redis-ttl', group: '已知教学键', task: '按秒读剩余过期时间',
    command: `${cli} TTL academy:catalog`, effect: 'read',
    detail: '非负数为剩余秒数。2.8 起，-1 是键存在但无过期，-2 是键不存在；2.6 及更早版本的 -1 不能区分这两种情况。', source: `${cmd}ttl/`,
  },
  {
    id: 'redis-pttl', group: '已知教学键', task: '核对短期标记的毫秒级余量',
    command: `${cli} PTTL academy:handoff`, effect: 'read',
    detail: '适合 TTL 的秒精度不够时用；7.2 中 -1、-2 是无过期与不存在的哨兵，不是负毫秒。命令不续期。', source: `${cmd}pttl/`,
  },
  {
    id: 'redis-memory', group: '实例观测', task: '比较 Redis 分配字节数与常驻内存',
    command: `${cli} INFO memory`, effect: 'read',
    detail: 'used_memory 与 used_memory_rss 分别对应分配器口径和 OS 常驻口径，不要把它们直接当作某个键的大小，也不要仅凭差值断言泄漏。', source: `${cmd}info/`,
  },
  {
    id: 'redis-stats', group: '实例观测', task: '计算同一实例两次采样间的键查找命中率',
    command: `${cli} INFO stats`, effect: 'read',
    detail: '记下 keyspace_hits 和 keyspace_misses。在计数连续且无重启或重置时，用命中增量除以两项增量之和；分母为零时没有可计算的窗口比例。', source: `${cmd}info/`,
  },
  {
    id: 'redis-replication', group: '实例观测', task: '区分当前角色和复制链路',
    command: `${cli} INFO replication`, effect: 'read',
    detail: '先读 role；主节点可读 connected_slaves，副本才报告面向主节点的 master_link_status。连接数或链路在线不能证明零延迟或有历史备份。', source: `${cmd}info/`,
  },
  {
    id: 'redis-persistence', group: '实例观测', task: '核对本机 RDB 后台保存状态与 AOF 开关',
    command: `${cli} INFO persistence`, effect: 'read',
    detail: '读 rdb_last_bgsave_status 与 aof_enabled。RDB 是时点快照，AOF 保存可重放的写操作；本查询不触发保存，也不能验证备份可恢复性。', source: `${cmd}info/`,
  },
  {
    id: 'redis-slowlog-len', group: '实例观测', task: '只记录慢日志的保留条数，不取参数',
    command: `${cli} SLOWLOG LEN`, effect: 'read',
    detail: '返回当前保留数量，不是所有历史慢请求数。阈值决定哪些执行会被记录，容量决定可保留多少；客户端网络等待不计入慢日志执行耗时。', source: `${cmd}slowlog-len/`,
  },
  {
    id: 'redis-preview-marker-key', group: '交接标记', task: '预检候选命令会引用哪个键，不运行写入',
    command: `${cli} COMMAND GETKEYS ${marker}`, effect: 'preview',
    detail: 'COMMAND GETKEYS（2.8.13 起）解析给定命令的键参数，本例只返回 academy:handoff。不会执行内层 SET，也不检验键是否已存在、当前身份能否写入或变更是否已获批。', source: `${cmd}command-getkeys/`,
  },
  {
    id: 'redis-create-marker', group: '交接标记', task: '获准后，仅在专用教学标记不存在时创建一分钟标记',
    command: `${cli} ${marker}`, effect: 'change',
    detail: '只在获准的教学主节点 DB 0 使用。单条 SET 的 NX 避免覆盖，EX 60 设置秒级过期（组合选项自 2.6.12 提供）。OK 才表示创建；空回复表示原键存在，既不替换也不续期。', source: `${cmd}set/`,
  },
];
