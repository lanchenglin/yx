# Kafka 命令速查

共 14 张卡片。把 broker、topic、partition、消费组与元数据 quorum 分开；根据实际 Kafka 版本和部署模式选择命令。

仅用于教学和人工核对，学堂不执行命令。[打开网页手册](http://127.0.0.1:43123/?view=commands&tool=kafka)。

## Kafka 4.2 · 主题与副本

### 只列出可见的教学主题名称 · 只读观察

```text
bin/kafka-topics.sh --bootstrap-server 127.0.0.1:9092 --list --topic 'academy-.*' --exclude-internal
```

--bootstrap-server 指向获准的本机 broker 入口；--topic 在列举时可用带引号的正则，--exclude-internal 排除内部主题。结果限于有 Topic Describe 权限的主题，不是全局资产清单。

[官方参考](https://kafka.apache.org/42/getting-started/quickstart/)

### 核对每个分区的 leader、分配副本与 ISR · 只读观察

```text
bin/kafka-topics.sh --bootstrap-server 127.0.0.1:9092 --describe --topic academy-events
```

只描述这个已存在的主题。每行按 Partition 对照 Leader、Replicas 与 Isr，不按副本列表的排列猜 leader。使用获准读取集群元数据及该 topic 的 Describe、DescribeConfigs 权限的身份。

[官方参考](https://kafka.apache.org/42/getting-started/quickstart/)

### 缩小到同步副本不足的分区 · 只读观察

```text
bin/kafka-topics.sh --bootstrap-server 127.0.0.1:9092 --describe --topic academy-events --under-replicated-partitions
```

在获准的主题描述上加状态过滤；未重分配时，ISR 数小于分配副本数便符合条件。即使这些分区仍有 leader 也会列出。查询成功但无匹配行，不代表所有应用都健康。

[官方参考](https://kafka.apache.org/42/operations/monitoring/)

## Kafka 4.2 · KRaft 元数据

### 识别元数据 quorum 的 leader 与投票成员 · 只读观察

```text
bin/kafka-metadata-quorum.sh --bootstrap-server 127.0.0.1:9092 describe --status
```

需获准 Describe 集群。describe --status 的 LeaderId、CurrentVoters 属于 KRaft 元数据日志，不是业务分区的副本清单。Kafka 4.x 只支持 KRaft，不查询 ZooKeeper。

[官方参考](https://kafka.apache.org/42/operations/kraft/#metadata-quorum-tool)

## Kafka 4.2 · 消费组与位移

### 确认教学消费组名是否对当前身份可见 · 只读观察

```text
bin/kafka-consumer-groups.sh --bootstrap-server 127.0.0.1:9092 --list
```

--list 查询可见的普通消费组，不启动消费者。可见范围取决于集群或相应组的 Describe 授权；空列表不一定表示集群没有组。

[官方参考](https://kafka.apache.org/42/operations/basic-kafka-operations/#managing-consumer-groups)

### 取得一个组的提交位置、日志末端和 lag · 只读观察

```text
bin/kafka-consumer-groups.sh --bootstrap-server 127.0.0.1:9092 --describe --group academy-reader --offsets
```

需获准 Describe 目标组及相关 topic。按分区读 CURRENT-OFFSET、LOG-END-OFFSET、LAG；两个位置有效才计算差值。lag 不是消息处理毫秒数；查询不加入组，不提交或重置位移。

[官方参考](https://kafka.apache.org/42/operations/basic-kafka-operations/#checking-consumer-position)

### 查分区实际分给了哪个活跃成员 · 只读观察

```text
bin/kafka-consumer-groups.sh --bootstrap-server 127.0.0.1:9092 --describe --group academy-reader --members --verbose
```

--members 列活跃成员，--verbose 增加 ASSIGNMENT。只针对获准描述的组；consumer 协议还要能 Describe 成员订阅的所有 topic。成员没有分区，不等于未加入组。

[官方参考](https://kafka.apache.org/42/operations/basic-kafka-operations/#managing-consumer-groups)

### 只核对协调器、组状态与成员数 · 只读观察

```text
bin/kafka-consumer-groups.sh --bootstrap-server 127.0.0.1:9092 --describe --group academy-reader --state
```

用获准的组描述身份看 COORDINATOR、STATE、#MEMBERS；采用 consumer 协议时也需相应 topic 的 Describe 权限。Stable 是组状态，不表示所有提交位置已经追到末端。

[官方参考](https://kafka.apache.org/42/operations/basic-kafka-operations/#managing-consumer-groups)

### 确定分区 0 目前最早可读的位置 · 只读观察

```text
bin/kafka-get-offsets.sh --bootstrap-server 127.0.0.1:9092 --topic academy-events --partitions 0 --time earliest
```

需目标 Topic Describe 权限。--partitions 0 限单分区，earliest 查日志起点；输出为 topic:partition:offset，起点未必是 0。没有指定组，也没有读取记录正文。

[官方参考](https://kafka.apache.org/42/javadoc/org/apache/kafka/clients/admin/OffsetSpec.html#earliest())

### 只看分区 0 的日志末端，不查询任何组 · 只读观察

```text
bin/kafka-get-offsets.sh --bootstrap-server 127.0.0.1:9092 --topic academy-events --partitions 0 --time latest
```

同样需获准 Describe 此主题。latest 查分区末端位置，不是最后一条消息的正文、产生时间或某个组的提交位置。日志末端减起点也未必等于当前可交付记录条数。

[官方参考](https://kafka.apache.org/42/javadoc/org/apache/kafka/clients/admin/OffsetSpec.html#latest())

## Kafka 4.2 · 配置与变更边界

### 只读某个主题显式设置的动态配置 · 只读观察

```text
bin/kafka-configs.sh --bootstrap-server 127.0.0.1:9092 --entity-type topics --entity-name academy-events --describe
```

--entity-type topics 与 --entity-name 一起限定资源。需能看见该 topic 并有 Topic DescribeConfigs 权限。未列出的键可能继承默认值；不代表功能关闭。

[官方参考](https://kafka.apache.org/42/configuration/topic-configs/)

### 覆盖列表没有 retention.ms，怎样查生效值？ · 只读观察

```text
bin/kafka-configs.sh --bootstrap-server 127.0.0.1:9092 --entity-type topics --entity-name academy-events --describe --all
```

--all 把继承项等也纳入指定主题的配置输出，仍需 Topic DescribeConfigs。只摘 retention.ms、来源与对应 cleanup.policy；按日志段解释保留策略，不整份转抄。

[官方参考](https://kafka.apache.org/42/configuration/topic-configs/#retention.ms)

### 评审副本分布草案，不迁移任何分区 · 变更预演

```text
bin/kafka-reassign-partitions.sh --bootstrap-server 127.0.0.1:9092 --topics-to-move-json-file academy-topics.json --broker-list '1,2,3' --generate
```

仅在虚构本机评审：给定已核准可读的文件 {"version":1,"topics":[{"topic":"academy-events"}]}，broker 列表是候选目标。需获准描述集群与该主题。--generate 只打印当前和建议分配，不提交迁移，也不验证实际迁移能否成功。

[官方参考](https://kafka.apache.org/42/operations/basic-kafka-operations/#automatically-migrating-data-to-new-machines)

### 辨认真实写入：为专用空白教学主题固定压缩策略 · 写入变更

```text
bin/kafka-configs.sh --bootstrap-server 127.0.0.1:9092 --entity-type topics --entity-name academy-scratch --alter --add-config compression.type=producer
```

仅作获批变更单示例：目标是虚构本机预置的空主题，已核实原来继承 producer、没有客户端使用；需该主题的 DescribeConfigs、AlterConfigs。即使值未变，也会写入主题级覆盖，以后不再随默认值变化。用 --describe 核对；不造消息测试。

[官方参考](https://kafka.apache.org/42/configuration/topic-configs/#compression.type)
