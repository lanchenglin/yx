import type { CommandCard } from '../kubectl-reference.js';

const docs = 'https://kafka.apache.org/42';
const ops = `${docs}/operations/basic-kafka-operations/`;
const groupDocs = `${ops}#managing-consumer-groups`;
const topicDocs = `${docs}/configuration/topic-configs/`;
const endpoint = '--bootstrap-server 127.0.0.1:9092';
const topics = `bin/kafka-topics.sh ${endpoint}`;
const groups = `bin/kafka-consumer-groups.sh ${endpoint}`;
const configs = `bin/kafka-configs.sh ${endpoint} --entity-type topics`;
const partitions = 'Kafka 4.2 · 主题与副本';
const consumers = 'Kafka 4.2 · 消费组与位移';
const settings = 'Kafka 4.2 · 配置与变更边界';

export const kafkaReference: CommandCard[] = [
  {
    id: 'kafka-topic-list', group: partitions, task: '只列出可见的教学主题名称',
    command: `${topics} --list --topic 'academy-.*' --exclude-internal`, effect: 'read',
    detail: '--bootstrap-server 指向获准的本机 broker 入口；--topic 在列举时可用带引号的正则，--exclude-internal 排除内部主题。结果限于有 Topic Describe 权限的主题，不是全局资产清单。', source: `${docs}/getting-started/quickstart/`,
  },
  {
    id: 'kafka-topic-describe', group: partitions, task: '核对每个分区的 leader、分配副本与 ISR',
    command: `${topics} --describe --topic academy-events`, effect: 'read',
    detail: '只描述这个已存在的主题。每行按 Partition 对照 Leader、Replicas 与 Isr，不按副本列表的排列猜 leader。使用获准读取集群元数据及该 topic 的 Describe、DescribeConfigs 权限的身份。', source: `${docs}/getting-started/quickstart/`,
  },
  {
    id: 'kafka-under-replicated', group: partitions, task: '缩小到同步副本不足的分区',
    command: `${topics} --describe --topic academy-events --under-replicated-partitions`, effect: 'read',
    detail: '在获准的主题描述上加状态过滤；未重分配时，ISR 数小于分配副本数便符合条件。即使这些分区仍有 leader 也会列出。查询成功但无匹配行，不代表所有应用都健康。', source: `${docs}/operations/monitoring/`,
  },
  {
    id: 'kafka-quorum-status', group: 'Kafka 4.2 · KRaft 元数据', task: '识别元数据 quorum 的 leader 与投票成员',
    command: `bin/kafka-metadata-quorum.sh ${endpoint} describe --status`, effect: 'read',
    detail: '需获准 Describe 集群。describe --status 的 LeaderId、CurrentVoters 属于 KRaft 元数据日志，不是业务分区的副本清单。Kafka 4.x 只支持 KRaft，不查询 ZooKeeper。', source: `${docs}/operations/kraft/#metadata-quorum-tool`,
  },
  {
    id: 'kafka-list-groups', group: consumers, task: '确认教学消费组名是否对当前身份可见',
    command: `${groups} --list`, effect: 'read',
    detail: '--list 查询可见的普通消费组，不启动消费者。可见范围取决于集群或相应组的 Describe 授权；空列表不一定表示集群没有组。', source: groupDocs,
  },
  {
    id: 'kafka-describe-offsets', group: consumers, task: '取得一个组的提交位置、日志末端和 lag',
    command: `${groups} --describe --group academy-reader --offsets`, effect: 'read',
    detail: '需获准 Describe 目标组及相关 topic。按分区读 CURRENT-OFFSET、LOG-END-OFFSET、LAG；两个位置有效才计算差值。lag 不是消息处理毫秒数；查询不加入组，不提交或重置位移。', source: `${ops}#checking-consumer-position`,
  },
  {
    id: 'kafka-group-members', group: consumers, task: '查分区实际分给了哪个活跃成员',
    command: `${groups} --describe --group academy-reader --members --verbose`, effect: 'read',
    detail: '--members 列活跃成员，--verbose 增加 ASSIGNMENT。只针对获准描述的组；consumer 协议还要能 Describe 成员订阅的所有 topic。成员没有分区，不等于未加入组。', source: groupDocs,
  },
  {
    id: 'kafka-group-state', group: consumers, task: '只核对协调器、组状态与成员数',
    command: `${groups} --describe --group academy-reader --state`, effect: 'read',
    detail: '用获准的组描述身份看 COORDINATOR、STATE、#MEMBERS；采用 consumer 协议时也需相应 topic 的 Describe 权限。Stable 是组状态，不表示所有提交位置已经追到末端。', source: groupDocs,
  },
  {
    id: 'kafka-earliest-offset', group: consumers, task: '确定分区 0 目前最早可读的位置',
    command: `bin/kafka-get-offsets.sh ${endpoint} --topic academy-events --partitions 0 --time earliest`, effect: 'read',
    detail: '需目标 Topic Describe 权限。--partitions 0 限单分区，earliest 查日志起点；输出为 topic:partition:offset，起点未必是 0。没有指定组，也没有读取记录正文。', source: `${docs}/javadoc/org/apache/kafka/clients/admin/OffsetSpec.html#earliest()`,
  },
  {
    id: 'kafka-latest-offset', group: consumers, task: '只看分区 0 的日志末端，不查询任何组',
    command: `bin/kafka-get-offsets.sh ${endpoint} --topic academy-events --partitions 0 --time latest`, effect: 'read',
    detail: '同样需获准 Describe 此主题。latest 查分区末端位置，不是最后一条消息的正文、产生时间或某个组的提交位置。日志末端减起点也未必等于当前可交付记录条数。', source: `${docs}/javadoc/org/apache/kafka/clients/admin/OffsetSpec.html#latest()`,
  },
  {
    id: 'kafka-topic-overrides', group: settings, task: '只读某个主题显式设置的动态配置',
    command: `${configs} --entity-name academy-events --describe`, effect: 'read',
    detail: '--entity-type topics 与 --entity-name 一起限定资源。需能看见该 topic 并有 Topic DescribeConfigs 权限。未列出的键可能继承默认值；不代表功能关闭。', source: topicDocs,
  },
  {
    id: 'kafka-topic-all-configs', group: settings, task: '覆盖列表没有 retention.ms，怎样查生效值？',
    command: `${configs} --entity-name academy-events --describe --all`, effect: 'read',
    detail: '--all 把继承项等也纳入指定主题的配置输出，仍需 Topic DescribeConfigs。只摘 retention.ms、来源与对应 cleanup.policy；按日志段解释保留策略，不整份转抄。', source: `${topicDocs}#retention.ms`,
  },
  {
    id: 'kafka-preview-assignment', group: settings, task: '评审副本分布草案，不迁移任何分区',
    command: `bin/kafka-reassign-partitions.sh ${endpoint} --topics-to-move-json-file academy-topics.json --broker-list '1,2,3' --generate`, effect: 'preview',
    detail: '仅在虚构本机评审：给定已核准可读的文件 {"version":1,"topics":[{"topic":"academy-events"}]}，broker 列表是候选目标。需获准描述集群与该主题。--generate 只打印当前和建议分配，不提交迁移，也不验证实际迁移能否成功。', source: `${ops}#automatically-migrating-data-to-new-machines`,
  },
  {
    id: 'kafka-scratch-compression', group: settings, task: '辨认真实写入：为专用空白教学主题固定压缩策略',
    command: `${configs} --entity-name academy-scratch --alter --add-config compression.type=producer`, effect: 'change',
    detail: '仅作获批变更单示例：目标是虚构本机预置的空主题，已核实原来继承 producer、没有客户端使用；需该主题的 DescribeConfigs、AlterConfigs。即使值未变，也会写入主题级覆盖，以后不再随默认值变化。用 --describe 核对；不造消息测试。', source: `${topicDocs}#compression.type`,
  },
];
