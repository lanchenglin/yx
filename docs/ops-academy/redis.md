# Redis 命令速查

共 16 张卡片。区分命令行与 Redis 会话。先确认实例、数据库和键类型；看到复制正常不等于拥有独立备份。

仅用于教学和人工核对，学堂不执行命令。[打开网页手册](http://127.0.0.1:43123/?view=commands&tool=redis)。

## 确认目标

### 确认固定教学 socket 当前能回答一个轻量请求 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 PING
```

无参数通常返回 PONG。固定为本机教学实例与 DB 0；PONG 不校验样件内容、持久化或业务就绪。

[官方参考](https://redis.io/docs/latest/commands/ping/)

### 核对服务端版本而非本机客户端版本 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 INFO server
```

在 server 小节读 redis_version。本套示例按 Redis Open Source 7.2 解读；只记录所需字段，不转发整段实例信息。

[官方参考](https://redis.io/docs/latest/commands/info/)

## 已知教学键

### 只判断这个样件键是否存在 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 EXISTS academy:catalog
```

单个键在查询时存在返回 1，不存在返回 0；不读取值，不能区分类型，也不表示下次读取时仍存在。

[官方参考](https://redis.io/docs/latest/commands/exists/)

### 确认应该用字符串命令还是 hash 命令 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 TYPE academy:catalog
```

教学目录预期类型为 hash；string 用 GET，hash 可用 HGET 选字段。none 是键不存在，不是字符串内容。

[官方参考](https://redis.io/docs/latest/commands/type/)

### 读取一个已知的小字符串样件 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 GET academy:label
```

只取预置的公开教学标签；不存在返回空回复，非字符串返回类型错误。不要靠空回复与空字符串的终端外观推断二者相同。

[官方参考](https://redis.io/docs/latest/commands/get/)

### 只核对目录样件的一个字段 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 HGET academy:catalog edition
```

只返回 edition，而非整份 hash；键缺失和字段缺失都可能得到空回复，若需区分再核对键是否存在。

[官方参考](https://redis.io/docs/latest/commands/hget/)

### 核对 hash 的字段数，不取字段值 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 HLEN academy:catalog
```

结果是一个 hash 的字段数，不是数据库的键数；不存在返回 0，类型不符则报错。

[官方参考](https://redis.io/docs/latest/commands/hlen/)

### 按秒读剩余过期时间 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 TTL academy:catalog
```

非负数为剩余秒数。2.8 起，-1 是键存在但无过期，-2 是键不存在；2.6 及更早版本的 -1 不能区分这两种情况。

[官方参考](https://redis.io/docs/latest/commands/ttl/)

### 核对短期标记的毫秒级余量 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 PTTL academy:handoff
```

适合 TTL 的秒精度不够时用；7.2 中 -1、-2 是无过期与不存在的哨兵，不是负毫秒。命令不续期。

[官方参考](https://redis.io/docs/latest/commands/pttl/)

## 实例观测

### 比较 Redis 分配字节数与常驻内存 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 INFO memory
```

used_memory 与 used_memory_rss 分别对应分配器口径和 OS 常驻口径，不要把它们直接当作某个键的大小，也不要仅凭差值断言泄漏。

[官方参考](https://redis.io/docs/latest/commands/info/)

### 计算同一实例两次采样间的键查找命中率 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 INFO stats
```

记下 keyspace_hits 和 keyspace_misses。在计数连续且无重启或重置时，用命中增量除以两项增量之和；分母为零时没有可计算的窗口比例。

[官方参考](https://redis.io/docs/latest/commands/info/)

### 区分当前角色和复制链路 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 INFO replication
```

先读 role；主节点可读 connected_slaves，副本才报告面向主节点的 master_link_status。连接数或链路在线不能证明零延迟或有历史备份。

[官方参考](https://redis.io/docs/latest/commands/info/)

### 核对本机 RDB 后台保存状态与 AOF 开关 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 INFO persistence
```

读 rdb_last_bgsave_status 与 aof_enabled。RDB 是时点快照，AOF 保存可重放的写操作；本查询不触发保存，也不能验证备份可恢复性。

[官方参考](https://redis.io/docs/latest/commands/info/)

### 只记录慢日志的保留条数，不取参数 · 只读观察

```text
redis-cli -s /run/academy/redis.sock -n 0 SLOWLOG LEN
```

返回当前保留数量，不是所有历史慢请求数。阈值决定哪些执行会被记录，容量决定可保留多少；客户端网络等待不计入慢日志执行耗时。

[官方参考](https://redis.io/docs/latest/commands/slowlog-len/)

## 交接标记

### 预检候选命令会引用哪个键，不运行写入 · 变更预演

```text
redis-cli -s /run/academy/redis.sock -n 0 COMMAND GETKEYS SET academy:handoff ready EX 60 NX
```

COMMAND GETKEYS（2.8.13 起）解析给定命令的键参数，本例只返回 academy:handoff。不会执行内层 SET，也不检验键是否已存在、当前身份能否写入或变更是否已获批。

[官方参考](https://redis.io/docs/latest/commands/command-getkeys/)

### 获准后，仅在专用教学标记不存在时创建一分钟标记 · 写入变更

```text
redis-cli -s /run/academy/redis.sock -n 0 SET academy:handoff ready EX 60 NX
```

只在获准的教学主节点 DB 0 使用。单条 SET 的 NX 避免覆盖，EX 60 设置秒级过期（组合选项自 2.6.12 提供）。OK 才表示创建；空回复表示原键存在，既不替换也不续期。

[官方参考](https://redis.io/docs/latest/commands/set/)
