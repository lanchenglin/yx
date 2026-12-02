import type { Course } from '../types.js';

const docs = 'https://kafka.apache.org/42';
const ops = `${docs}/operations/basic-kafka-operations/`;
const endpoint = '--bootstrap-server 127.0.0.1:9092';
const topic = `bin/kafka-topics.sh ${endpoint}`;
const group = `bin/kafka-consumer-groups.sh ${endpoint} --describe --group academy-reader`;
const configs = `bin/kafka-configs.sh ${endpoint} --entity-type topics --entity-name academy-events`;

export default {
  id: 'kafka', title: 'Kafka：从分区副本查到消费进度',
  intro: '交接一套虚构的本机 Kafka 4.2 教学集群。Kafka 4.x 只支持 KRaft，不再支持 ZooKeeper 模式。你获准查看 academy-events、普通消费组 academy-reader 及相关元数据。命令和输出均为纸上练习：不连接集群，不生产或试消费消息，不改组位移。',
  lessons: [
    {
      id: 'kafka-topology', title: '分清两种 leader',
      goal: '给定一个 broker 入口，分别找出业务分区的 leader 和元数据 quorum 的 leader。',
      notes: [
        'topic 是一组具名的分区日志；offset 标识分区内的位置，不是整个 topic 的全局序号。broker 承载分区副本，一个分区在有 leader 时由一个 leader 副本负责写入。',
        '--bootstrap-server 指定发现集群的起始 broker，不是把所有请求固定到它。KRaft controller 管理集群元数据；controller leader 与某个业务分区的 leader 是不同角色。',
      ],
      sources: [
        { label: 'Apache Kafka 4.2：查看 topic、分区与副本', url: `${docs}/getting-started/quickstart/` },
        { label: 'Apache Kafka：从 4.0 起只支持 KRaft', url: `${docs}/getting-started/upgrade/#upgrading-servers-to-401-from-any-version-33x-through-39x` },
        { label: 'Apache Kafka 4.2：元数据 quorum 状态', url: `${docs}/operations/kraft/#metadata-quorum-tool` },
      ],
      questions: [
        {
          id: 'kafka-find-partition', kind: 'command', stem: '工单要填 academy-events 每个分区的编号、leader 和副本 broker。哪条只读命令直接给出这张表？',
          choices: [
            [`${topic} --list`, '只列可见的 topic 名，没有分区明细。'],
            [`${topic} --describe --topic academy-events`, '描述指定 topic，逐分区列出 Partition、Leader、Replicas 和 Isr。'],
            [`${group} --state`, '这是消费组协调状态；组协调器不是业务分区 leader 清单。'],
            [`bin/kafka-metadata-quorum.sh ${endpoint} describe --status`, '它报告管理元数据的 quorum，不列这个 topic 的副本分布。'],
          ], answer: 1,
        },
        {
          id: 'kafka-read-topology', kind: 'output', stem: '值班员只截取了以下字段。哪条记录能直接写进交接单？',
          evidence: '模拟输出：kafka-topics.sh --describe（节选）\nTopic: academy-events  PartitionCount: 2  ReplicationFactor: 3\nTopic: academy-events  Partition: 0  Leader: 2  Replicas: 1,2,3  Isr: 1,2,3\nTopic: academy-events  Partition: 1  Leader: 1  Replicas: 1,3,2  Isr: 1,3,2',
          choices: [
            ['topic 有三个分区', '3 是副本因子，PartitionCount 才是分区数。'],
            ['两个分区都由 broker 1 领写', 'Replicas 中的第一个编号未必是当前 leader；分区 0 的 Leader 是 2。'],
            ['分区 0 的 leader 在 broker 2，分区 1 的在 broker 1', '分别读取每一行的 Partition 和 Leader，两个分区可以由不同 broker 领写。'],
            ['两个分区各有一个 offset 42，因此两条记录含义相同', '表里没有 offset；即使数值相同，不同分区的位置也不是同一条记录。'],
          ], answer: 2,
        },
        {
          id: 'kafka-controller-role', kind: 'case', stem: '交接会上有人认为两个 leader 编号不一致就是故障。如何答复？',
          evidence: '模拟同一时刻的两份快照：metadata quorum 的 LeaderId 为 101；academy-events 分区 0 的 Leader 为 2。此教学集群的 controller 与 broker 分开部署。',
          choices: [
            ['两个值不必相同，一个管元数据日志，一个管业务分区日志', '101 是当前 KRaft 元数据 leader；2 是分区 0 的 leader。不同角色不构成冲突。'],
            ['101 是该消费组已提交的 offset', 'LeaderId 是节点标识；要查组提交位置须看组的 offsets 视图。'],
            ['应以 101 覆盖交接单上所有分区的 leader', 'controller 管理元数据，但各分区的实际 leader 仍要逐分区读取。'],
            ['还缺 ZooKeeper 选主结果，不能识别任何一个 leader', 'Kafka 4.x 的元数据由 KRaft 管理，不存在这个版本的 ZooKeeper 模式。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'kafka-replicas', title: '判断副本不足，不猜故障原因',
      goal: '比较 Replicas、Isr 与 min.insync.replicas，把同步副本不足和没有 leader 区分开。',
      notes: [
        'Replicas 是分配到该分区的副本所在 broker；Isr 是当前被认定为同步的副本集合，包含正常工作的 leader。它是成员集合，不是落后多少字节或多少秒。',
        '本关没有副本重分配。ISR 少于分配副本数是 under-replicated；这不等同于低于 min.insync.replicas。讨论要求 acks=all 的写入时，要另外对照最小 ISR 门槛。',
      ],
      sources: [
        { label: 'Apache Kafka 4.2：复制与 ISR', url: `${docs}/design/design/` },
        { label: 'Apache Kafka 4.2：min.insync.replicas', url: `${docs}/configuration/topic-configs/#min.insync.replicas` },
        { label: 'Apache Kafka 4.2：topic 描述与副本分配', url: ops },
      ],
      questions: [
        {
          id: 'kafka-filter-isr', kind: 'command', stem: '已固定命令为 kafka-topics.sh 对 academy-events 做 --describe。只想列出同步副本不足的分区，应追加什么？',
          choices: [
            ['--unavailable-partitions', '筛选没有可用 leader 的分区；有 leader 的分区也可能少一个同步副本。'],
            ['--under-min-isr-partitions', '这是更具体的最小 ISR 门槛视图，可能漏掉仍达到门槛但未同步齐的分区。'],
            ['--exclude-internal', '排除内部 topic，不按分区副本状态筛选。'],
            ['--under-replicated-partitions', '过滤到 ISR 数不足的分区；不触发任何副本迁移。'],
          ], answer: 3,
        },
        {
          id: 'kafka-compare-isr', kind: 'output', stem: '在这次采样中，哪个 broker 上的副本仍在分配表内，却不在同步集合内？',
          evidence: '模拟输出：Topic: academy-events  Partition: 1  Leader: 3  Replicas: 1,2,3  Isr: 3,1',
          choices: [
            ['broker 1', '1 同时出现在 Replicas 和 Isr；两个列表的顺序不必一致。'],
            ['broker 2', '2 在 Replicas 中，不在 Isr 中。仅凭这一行不能断言 broker 2 已停机。'],
            ['broker 3', '3 是本行 leader，也在同步集合内。'],
            ['没有，副本因子仍是 3', '分配了三个副本并不代表三个都在 Isr；要比较成员而不只是看分配数量。'],
          ], answer: 1,
        },
        {
          id: 'kafka-minimum-isr', kind: 'case', stem: '同事说“少了一个 ISR，所以所有写入都失败了”。按现有证据，怎样答复？',
          evidence: '模拟交接：分区 1 的 leader 可用；分配 3 个副本，ISR 为 2 个；生效的 min.insync.replicas=2，生产端要求 acks=all。未提供写入结果。',
          choices: [
            ['ISR 达到 2 就说明每一笔业务写入都已成功', '达到门槛不等于有请求、更不等于已拿到确认。'],
            ['acks=all 总是要求 3 个分配副本都确认', 'all 指当前 ISR，并要满足最小 ISR 数，不固定等于副本因子。'],
            ['副本未同步齐，但这次仍达到最小 ISR；不能据此判断实际写入结果', '2 小于分配数 3，却等于门槛 2；现有证据没有确认或报错记录。'],
            ['ISR 少于 3 就表示该分区没有 leader', '有无 leader 要读 leader 字段；本例已经给出可用 leader。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'kafka-group-offsets', title: '用位移差交接消费进度',
      goal: '按组、topic 和分区读提交位置与末端位置；区分积压趋势、处理耗时和成员分配。',
      notes: [
        '组的 CURRENT-OFFSET 是已提交的恢复位置（下一次从哪里继续），不是应用此刻的内存位置。数值有效时，LAG = LOG-END-OFFSET − CURRENT-OFFSET；缺失值不作零处理。',
        'lag 的单位是 offset 差，不是毫秒。压缩或事务等因素会使可见记录的 offset 不连续，位移差也不一定等于可交付消息条数。用只读管理查询比较同一组同一分区，不加入组或重置位移。',
      ],
      sources: [
        { label: 'Apache Kafka 4.2：消费组与位移列', url: `${ops}#managing-consumer-groups` },
        { label: 'Apache Kafka 4.2：KafkaConsumer 的当前位置与提交位置', url: `${docs}/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html` },
      ],
      questions: [
        {
          id: 'kafka-read-commits', kind: 'command', stem: '现场不能加入 academy-reader，只要这个组各分区的提交位置和 lag。选哪项？',
          choices: [
            [`${group} --offsets`, '这是管理端的组描述查询，读提交位置与日志末端，不消费记录或提交 offset。'],
            [`${group} --members --verbose`, '成员视图侧重分区分配，不列所需的提交位置和 lag。'],
            [`${group} --state`, '组状态视图给出状态、成员数等，不是各分区位移表。'],
            [`${topic} --describe --topic academy-events`, 'topic 描述给出分区副本信息，不针对某个组读取提交位置。'],
          ], answer: 0,
        },
        {
          id: 'kafka-calculate-gap', kind: 'output', stem: '如何准确解释分区 1 这一行？',
          evidence: '模拟输出：academy-reader 的 --offsets（节选）\nTOPIC          PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG\nacademy-events 0          400             400             0\nacademy-events 1          120             155             35',
          choices: [
            ['分区 1 上每条消息的处理时间为 35 毫秒', '两个位置相减没有时间单位；要判断处理耗时需另外的计时证据。'],
            ['这个组已经提交了位置 155', '155 在 LOG-END-OFFSET 列，分区 1 的提交位置是 120。'],
            ['两个分区的 offset 可以合成一个全局恢复位置 520', '组分别为每个 topic-partition 保存位置，相加不能用于恢复。'],
            ['分区 1 的末端位置比该组的提交位置高 35 个 offset', '155 − 120 = 35。这是采样时的位置差，不能直接换算成业务时延。'],
          ], answer: 3,
        },
        {
          id: 'kafka-gap-trend', kind: 'case', stem: '两次交班采样都记录了同一组、同一分区。下列哪项值得报告？',
          evidence: '模拟连续采样（提交位置 / 末端位置）：10:00 为 120 / 155；10:05 为 145 / 165。两次组状态均显示 Stable。',
          choices: [
            ['末端从 155 变为 165，所以积压增加了 10', '只比较了末端；同一时间内提交位置也向前推进。'],
            ['两次采样间 lag 从 35 降到 20；单条处理时延仍未知', '提交位置推进 25，末端推进 10，两者的差缩小 15。这是趋势，不是每条消息的秒表。'],
            ['Stable 证明第二次采样时 lag 为零', 'Stable 描述组状态，不表示所有分区的提交位置都等于末端。'],
            ['提交推进 25 就证明 25 条记录全已在下游持久化', '提交策略由应用决定；位移快照不提供下游写入凭证。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'kafka-topic-configs', title: '区分主题覆盖值和继承值',
      goal: '用配置的作用域与来源解释保留策略，不把某一行配置误报成实际删除事件。',
      notes: [
        'kafka-configs.sh 的 --entity-type topics 与 --entity-name 一起限定主题。--describe 默认查该实体的动态覆盖项；--describe --all 包括默认或继承的配置，按需读对应行及来源。',
        'cleanup.policy=delete 时，retention.ms 约束基于时间的日志段保留；清理以段为单位，还可能受大小限制影响。它不是每条记录精确到期的倒计时，也不是消费组的处理超时。',
      ],
      sources: [
        { label: 'Apache Kafka 4.2：topic 配置、覆盖与默认值', url: `${docs}/configuration/topic-configs/` },
        { label: 'Apache Kafka 4.2：retention.ms 的单位及作用', url: `${docs}/configuration/topic-configs/#retention.ms` },
        { label: 'Apache Kafka 4.2：配置读取的授权', url: `${docs}/security/authorization-and-acls/` },
      ],
      questions: [
        {
          id: 'kafka-show-overrides', kind: 'command', stem: '交接单只要 academy-events 自己的动态覆盖项，不要继承的默认值。选哪条？',
          choices: [
            [`${configs} --describe --all`, '--all 会扩展到全部可见配置，并非只列本主题的覆盖项。'],
            [`${group} --offsets`, '消费组位移表回答处理到哪里，不回答 topic 配置来自哪里。'],
            [`${configs} --describe`, '实体类型与实体名锁定目标；不带 --all 时显示主题级动态覆盖。'],
            [`${topic} --list`, '名称清单不能给出配置键、值或来源。'],
          ], answer: 2,
        },
        {
          id: 'kafka-retention-units', kind: 'output', stem: '如何解释这项覆盖？',
          evidence: '模拟输出：kafka-configs.sh --describe（仅摘键值）\nDynamic configs for topic academy-events are:\n  cleanup.policy=delete\n  retention.ms=21600000',
          choices: [
            ['这个 topic 的时间保留阈值为 6 小时，清理对象是日志段', '21,600,000 毫秒是 6 小时；这是策略参数，不是某条记录已被删除的证据。'],
            ['每条消息写入后恰在第 6 小时被逐条删除', '策略按日志段清理，不能据此给单条记录承诺准确删除时刻。'],
            ['所有 topic 都采用这两个覆盖值', '输出对准 academy-events；其他主题可能继承或覆盖不同的值。'],
            ['该组一条消息最多允许处理 6 小时', 'retention.ms 是主题的日志保留参数，不是消费调用的处理时限。'],
          ], answer: 0,
        },
        {
          id: 'kafka-inherited-value', kind: 'case', stem: '另一班次核对同一主题时，动态覆盖列表中没有 retention.ms。该怎么查证？',
          evidence: '模拟工单：只读查询成功，尚未读取完整配置；需要填“此刻生效的时间保留值”，而不是改策略。',
          choices: [
            ['缺少覆盖项就填 0 毫秒', '缺少主题覆盖不代表值为零；还可能继承服务端设置。'],
            ['看组 lag 数字，把它当作 retention.ms', 'lag 是位置差，和以毫秒计的保留参数属于不同对象与单位。'],
            ['照抄文档默认值，不必看教学集群', '部署可以配置与软件默认值不同的 broker 默认策略。'],
            ['对同一 topic 做 --describe --all，核对 retention.ms 的值与来源', '完整配置可见继承项；确认作用域和来源后再填单，无需写入或试消费。'],
          ], answer: 3,
        },
      ],
    },
  ],
} satisfies Course;
