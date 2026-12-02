# ZooKeeper 命令速查

共 14 张卡片。命令以有权读取的教学命名空间为例。普通会话、znode 数据、会话存活和集群多数派须分别判断。

仅用于教学和人工核对，学堂不执行命令。[打开网页手册](http://127.0.0.1:43123/?view=commands&tool=zookeeper)。

## zkCli 3.9 · 路径与节点

### 核对当前用的是哪一版 CLI · 只读观察

```text
version
```

以下命令均在已获准的虚构本机 127.0.0.1:2181 教学 zkCli 会话中解读，不是系统 shell 命令。version 无参数，只读本地客户端版本，不要求节点 ACL，也不能证明服务端是同一版本。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 盘点服务目录下一层的注册名 · 只读观察

```text
ls /academy/services
```

需要对 services 节点有 READ 权限。参数为绝对路径；不加 -R，只列直接子节点名，不读取子节点数据。能列出名字不等于获准读取对应孩子的值。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 同时记录直接子节点名和父节点的子列表版本 · 只读观察

```text
ls -s /academy/services
```

-s 在名单后附父节点的 Stat，读取权限针对该父节点。cversion 是孩子列表的变更计数，numChildren 是当前数量；这些字段不是各个孩子的数据版本。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 读取已知只有颜色标签的教学节点 · 只读观察

```text
get /academy/mode
```

需要该节点的 READ 权限，并事先确认正文在授权范围内；这里只读一个虚构标签。get 返回该路径自身的数据，不列孩子；并不适合只获准查元数据的工单。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 把标签值与同一次读取的数据版本配对 · 只读观察

```text
get -s /academy/mode
```

同样需要目标节点的 READ 权限。-s 随值附上 Stat；例如 blue 和 dataVersion=3 是本次样本的一对值。aclVersion 管 ACL，不能用作数据版本。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 不显示正文，只看创建、修改和长度字段 · 只读观察

```text
stat /academy/mode
```

仅对获准查看元数据的路径使用。stat path 在 zkCli 中查存在性与 Stat：cZxid 记创建，mZxid 记最近数据变更，dataLength 单位为字节；它不是查询服务端状态的四字命令 stat。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

## zkCli 3.9 · 会话与通知

### 查看当前会话拥有的教学工作节点 · 只读观察

```text
getEphemerals /academy/workers/slot-
```

在已授权会话中按路径前缀过滤本会话的临时节点，例如 /academy/workers/slot-a。参数不是正则，也不是遍历所有客户端；空结果不能证明别的会话没有注册。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 读取教学标签，并等一次数据变化通知 · 只读观察

```text
get -w /academy/mode
```

需此节点 READ 权限。-w 除读值外，还在当前会话登记一次性数据 watch，不写 znode。节点数据变化或节点删除可触发；事件不含新值，若仍需观察应重读并重新登记。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 记录当前成员名，关注下一次名单变化 · 只读观察

```text
ls -w /academy/workers
```

需要 workers 节点 READ 权限。-w 在列直接子节点时登记普通子节点 watch，不改变成员数据。子节点增删可触发名单通知，单改某个孩子的正文不会；一次通知不是变更明细。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

### 没看到通知时先查 zkCli 是否打印 watch · 只读观察

```text
printwatches
```

不带 on/off，只读本地 CLI 的显示开关，不需要额外服务端权限。on 不代表注册过目标路径的 watch，off 也不表示会话已经过期。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)

## zkCli 3.9 · 成员配置

### 核对配置的是哪些 participant 和 observer · 只读观察

```text
config
```

无参数，读取获准查看的 ensemble 成员配置（配置节点默认可读）。participant 参与投票，observer 不投票；这是成员清单，不是就绪检查，不需要启用 ruok。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperReconfig.html)

### 从同一配置读取客户端入口，而非成员间选举端口 · 只读观察

```text
config -c
```

在有成员配置读取授权的本机样本中，-c 输出配置版本和客户端连接串。结果来自当前连接服务器知道的配置，不证明每个列出的入口都能响应；不要据此探测端口。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperReconfig.html)

### 给一份成员配置配上配置节点的状态字段 · 只读观察

```text
config -s
```

同样只需获准读取配置。-s 附上配置 znode 的 Stat；其中 dataVersion 是该节点的数据版本，不是 zkCli 软件版本，也不是此刻形成了多数派的证据。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperReconfig.html)

## zkCli 3.9 · 条件写入边界

### 辨认条件写入：只在旧版本仍匹配时改教学标签 · 写入变更

```text
set -v 3 /academy/scratch/label green
```

仅作虚构本机专用练习节点的获批变更示例，需该节点 WRITE 权限。-v 3 比较事先读取的 dataVersion，不是预演：匹配就写、版本递增且可能触发 watch；BadVersion 则停止并重读，不去掉版本条件。

[官方参考](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html)
