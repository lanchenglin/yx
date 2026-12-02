import { kubectlReference, type CommandCard } from '../kubectl-reference.js';
import { kubectlExtra } from './kubectl-extra.js';
import { dockerReference } from './docker.js';
import { mysqlReference } from './mysql.js';
import { nginxReference } from './nginx.js';
import { redisReference } from './redis.js';
import { kafkaReference } from './kafka.js';
import { zookeeperReference } from './zookeeper.js';

import { dockerWorkflow, mysqlWorkflow } from './common-operations.js';

export const effectLabels: Record<CommandCard['effect'], string> = {read:'只读观察', preview:'变更预演', change:'写入变更'};
export interface Handbook { id: string; title: string; context: string; cards: CommandCard[] }
export const handbooks: Handbook[] = [
  {id:'kubectl', title:'kubectl', context:'以虚构教学集群为例；先核对 context、命名空间、对象和发布审批。', cards:[...kubectlReference,...kubectlExtra]},
  {id:'docker', title:'Docker', context:'先核对 Docker context 及 Compose 项目。镜像、容器、卷与 Compose 服务不是同一种对象。',cards:[...dockerReference,...dockerWorkflow]},
  {id:'mysql', title:'MySQL', context:'SQL 在获准的 MySQL 教学会话中解读；\\G 是 mysql 客户端纵向显示终结符。复制字段请按实际服务端版本判断。',cards:[...mysqlReference,...mysqlWorkflow]},
  {id:'nginx', title:'Nginx', context:'配置检查不会替代业务探测。配置展开和日志可能含内部数据，不把整段原文交给无关人员。',cards:nginxReference},
  {id:'redis', title:'Redis', context:'区分命令行与 Redis 会话。先确认实例、数据库和键类型；看到复制正常不等于拥有独立备份。',cards:redisReference},
  {id:'kafka', title:'Kafka', context:'把 broker、topic、partition、消费组与元数据 quorum 分开；根据实际 Kafka 版本和部署模式选择命令。',cards:kafkaReference},
  {id:'zookeeper',title:'ZooKeeper',context:'命令以有权读取的教学命名空间为例。普通会话、znode 数据、会话存活和集群多数派须分别判断。',cards:zookeeperReference},
];
