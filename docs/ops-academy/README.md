# 运维学堂

独立分支 `feat/ops-academy`。这是给值班新人和想随时复习的运维同学的一本中文习题册，不是接入生产的命令控制台。[本机入口](http://127.0.0.1:43123/) · [直接打开 K8s 组件](http://127.0.0.1:43123/?course=components) · [完整课程目录、知识点与出处](curriculum.md)。

## 这次可以学什么

目前有 **11 门大关、99 个小关、413 道四选一练习**；每个选项都有解析。命令手册另有 **171 张**任务卡，不计入题量。

| 大关 | 小关 / 题 | 打开后先学什么 |
| --- | ---: | --- |
| Linux 基础 | 6 / 27 | 路径与管道、账号权限、进程、空间与 inode、systemd 与日志。 |
| 网络基础 | 6 / 25 | 从地址、路由、DNS、监听查到 TLS/HTTP，分清每层证据。 |
| [Docker](http://127.0.0.1:43123/?course=docker) | 8 / 30 | 镜像与容器、日志与资源、命名卷与退出实例、Compose 配置和运行实例的差别。 |
| [Kubernetes 日常操作](http://127.0.0.1:43123/?course=kubernetes) | 21 / 91 | context、事件、rollout、条件等待、ConfigMap 更新方式、启动探针与 CrashLoopBackOff。 |
| K8s 相关组件 | 16 / 66 | 从 API Server、etcd 和调度器到 kubelet、CRI、CNI、CSI、CoreDNS 和可选组件。 |
| [MySQL 基础与主从复制](http://127.0.0.1:43123/?course=mysql) | 12 / 62 | 先学库表、查询聚合、索引、计划、事务和锁，再读 binlog/relay log、GTID 与复制延迟。以 MySQL 8.4 为准，不把旧语法当别名。 |
| [Nginx](http://127.0.0.1:43123/?course=nginx) | 4 / 17 | 配置测试与展开、Host/location 与代理路径、拆分客户端和上游状态、获批 reload。 |
| [Redis](http://127.0.0.1:43123/?course=redis) | 5 / 20 | 键类型与 TTL、SCAN 游标、INFO、慢日志、复制与持久化；以 Redis Open Source 7.2 为教学前提。 |
| [Kafka](http://127.0.0.1:43123/?course=kafka) | 4 / 17 | Kafka 4.2/KRaft：分区 leader 与元数据 leader、ISR、消费组 offset/lag、topic 配置覆盖。 |
| [ZooKeeper](http://127.0.0.1:43123/?course=zookeeper) | 4 / 17 | zkCli 3.9：znode、版本与 zxid、临时节点与会话、watch 与投票多数。与 Kafka 4.x 课程独立。 |
| [基础排障](http://127.0.0.1:43123/?course=troubleshooting) | 13 / 41 | 时间线、磁盘/内存/CPU 与网络分层；另有七个原创故障场景（描述符、定时任务、Swap、节流、OOM、网关、Pod 启动）。 |

### MySQL 主从复制怎么练

以 MySQL 8.4 的术语「源（source）/副本（replica）」讲主从。建议先读前六个基础小关中与事务和锁有关的笔记，再按这条线路走。点击链接打开 MySQL 大关并定位到相应的小关；不是随机抽题。

| 小关 | 题数 | 本关要解决的问题 |
| --- | ---: | --- |
| [复制链路与线程](http://127.0.0.1:43123/?course=mysql#lesson-mysql-replication-path) | 8 | 一笔提交先经过谁？源 binlog、relay log 和 worker 的坐标分别能证明什么？ |
| [半同步确认](http://127.0.0.1:43123/?course=mysql#lesson-mysql-semisync) | 6 | ACK 确认的是收到并刷入 relay log，还是已经应用？超时降级后，成功回执说明什么？ |
| [GTID 检查点](http://127.0.0.1:43123/?course=mysql#lesson-mysql-gtid) | 8 | 多来源、集合空洞、purged 历史与自动定位，如何分清“已收到”和“已执行”？ |
| [延迟判断](http://127.0.0.1:43123/?course=mysql#lesson-mysql-lag) | 7 | 两次位置采样怎样比？秒数为 0、NULL 或配置延迟时，还需要什么证据？ |
| [副本、备份与恢复点](http://127.0.0.1:43123/?course=mysql#lesson-mysql-backup) | 7 | 基线与日志能否接续？副本是否能代替历史备份？RPO 和 RTO 如何分别验收？ |
| [综合值班：结算批次为何仍是待结](http://127.0.0.1:43123/?course=mysql#lesson-mysql-replication-shift) | 8 | 同一个事件，从读池路由、worker 锁等待和事务重试，一直跟进到复制已执行但报表仍保留旧读视图。 |

以上六关共 **44 题**。题目按证据难度逐步增加，每题四项解析，不把修改生产参数当成答题任务。其他技术大关也保留简单的入门关，把复杂现场扩成较长的小关。既有题目的 ID 不变，原先在三题版练过的记录依然有效，新题另计。

### 产品命令手册

[打开可搜索的命令手册](http://127.0.0.1:43123/?view=commands&tool=docker)，用“选择产品手册”切换，再按任务、关键词和操作性质筛选。卡片包含完整示例、参数、适用边界及官方参考。SQL 在 mysql 客户端、ZooKeeper 指令在 zkCli 中使用；不是把所有卡片都粘到 Shell 执行。学堂本身不会执行任何命令。

**离线阅读：**[Docker（30）](docker.md) · [kubectl（58）](kubectl.md) · [MySQL（27）](mysql.md) · [Nginx（12）](nginx.md) · [Redis（16）](redis.md) · [Kafka（14）](kafka.md) · [ZooKeeper（14）](zookeeper.md)。

**例题是怎样选的：**[本地台账选题与改编说明](case-intake.md)列明采用的主题、重写的证据与剔除原则，不把镜像当成浏览器运行时依赖。

### 发布值班：先看模板，再回滚，再确认

[revision 12 完整交接示例](rollout.md) · [58 张 kubectl 命令卡（Markdown）](kubectl.md) · [打开网页手册，直接筛选 rollout](http://127.0.0.1:43123/?view=kubectl&q=rollout)。按工作范围与权限、查询筛选与输出、事件与日志、资源与服务、Deployment 发布控制、发布预演与变更分类；网页可同时按关键词、类别和操作性质过滤。只读题目仍只读，预演和实际写入有独立标识。不要把客户端等待上限当作自动回滚策略。

### 两个 K8s 值班专题

- **[Deployment / Pod Terminating](deployment-terminating.md)**：4 个小关、34 道题。先看是谁在删除，再区分 Pod 的本机优雅退出、清理控制器/节点/卷阻塞，以及旧连接排空。PDB 拒绝驱逐、策略等待新副本等只是外观相似，并非已进入删除流程。[进入分流题](http://127.0.0.1:43123/?course=kubernetes#lesson-kubernetes-deployment-terminating)。
- **[iptables 与 IPVS 对照表](kube-proxy-modes.md)**：3 个小关、25 道题，包括[仅一台节点上的 Pod 访问新 Service 失败](http://127.0.0.1:43123/?course=components#lesson-components-service-node-skew)的 10 道实战题。共同的 Service/EndpointSlice 输入、规则链与内核虚拟服务表、后端选择、连接跟踪、运行模式取证，以及 nftables 与 IPVS 的版本边界。[进入代理模式题](http://127.0.0.1:43123/?course=components#lesson-components-proxy-iptables-ipvs)。

### 从一条链路认识 K8s 组件、接口与节点转发模式

创建 Deployment 时，**API Server** 接受并校验请求，以 **etcd** 持久化集群状态。**kube-controller-manager** 中的控制器分别调谐 Deployment、ReplicaSet 等对象；**scheduler** 为尚未绑定的 Pod 选节点。节点上的 **kubelet** 协调 **CRI/容器运行时** 完成容器生命周期；集群网络依靠 **CNI 插件** 等具体实现，持久卷按部署方式由 **CSI 驱动**配合 Kubernetes 存储组件处理。etcd 不存业务数据卷、调度器不启动容器。

工作负载启动后，**CoreDNS** 提供名称发现；**Service 转发实现**（常见为 kube-proxy，也可由其他数据面提供）根据 Service 与 EndpointSlice 等信息转发请求。**Ingress Controller** 处理匹配的入口规则；**Metrics Server** 为 `kubectl top` 等提供近期 CPU/内存指标；需要对接云资源时可有 **cloud-controller-manager**。后面三者按环境部署，不是每个集群必装，相应职责也不会因为名称相似而互换。

## 建议学习方式

1. 每次选一个小关，先点「先读懂」，用自己的话回答“观察的对象是什么？输出能证明什么、不能证明什么？”
2. 选一个答案，读**全部四个选项**的解释。选错不会扣血；错题本只收录最近一次答错的题，复练答对后移出。重练会换选项位置，不靠记 A/B/C/D。
3. 小关不限制三题：目录按关显示「已练 / 总数」，可从第一道未练题继续；首页「继续上次」保存最近小关下一题的书签；「练三题」优先最近答错、其次未做，独立于小关书签。可在「搜索与速查」搜 `API Server`、`etcd`、`kubelet`、`docker logs`、`df -i` 等词。
4. 进度只在当前浏览器、同一个站点地址的 localStorage 保存。换设备/端口不会自动同步。不需要模型、后台账号、集群、Docker daemon、kubeconfig 或终端。访问参考文档才需外网。题中给出的是合成场景和既定权限，不是让学员在生产环境执行操作。

## 运行和维护

在仓库根按 [CONTRIBUTING](../../CONTRIBUTING.md) 准备 Node、Bun 与冻结依赖。开发运行 `bun run academy:dev`；生成发布文件用 `bun run academy:build`，本机预览 `bun run academy:preview`（回环端口 43123，两者不要同时启动）。也可将 `dist/ops-academy/` 单独托管到静态服务，无需复制旧工作台、项目目录或服务配置。

[课程数据](../../src/renderer/ops-academy/courses/)与[类型定义](../../src/renderer/ops-academy/types.ts)独立于答题界面。每题一个稳定 ID、一个最佳答案、四个不同选项及其适用条件；模拟输出写在 `evidence`，参考链接写在小关的 `sources`。增删内容后运行 `bun run academy:catalog` 重建手册，`bun run academy:catalog --check` 检查是否同步。此版是**已编写与校对的内置题库**，不是自动导入 PDF 或自动编答案的文档生成器。

## 已验证的体验

[etcd 四项解析截图](evidence/etcd-feedback.png) · [浏览器实测记录](evidence/browser.json)。Chrome 中已验证读组件说明 → 故意选错 → 四项都展开 → 刷新后继续下一题 → 回错题本复习 → 答对移出 → 查询命令 → 手机宽度练三题。当前服务只监听本机回环地址，原工作台无需切换分支或停机；纯静态文件不含账号或命令执行接口。清理该站点的浏览器数据会清除个人进度。
