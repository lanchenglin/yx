# Docker 命令速查

共 30 张卡片。先核对 Docker context 及 Compose 项目。镜像、容器、卷与 Compose 服务不是同一种对象。

仅用于教学和人工核对，学堂不执行命令。[打开网页手册](http://127.0.0.1:43123/?view=commands&tool=docker)。

## 引擎与本地清单

### 这次 CLI 选中哪个 context？ · 只读观察

```text
docker context show
```

输出当前 context 名，不切换目标。名字叫 dev-local 还不足以证明端点就在本机，尤其不能据此批准变更。

[官方参考](https://docs.docker.com/reference/cli/docker/context/show/)

### 把 context 名称与引擎端点对上 · 只读观察

```text
docker context ls
```

对照列表中的名称、星号和 DOCKER ENDPOINT；本课的开发容器位于事先核准的本机引擎。列出端点不等于已连通或获准操作。

[官方参考](https://docs.docker.com/reference/cli/docker/context/ls/)

### 交接正在运行的容器，只列名称、镜像和状态 · 只读观察

```text
docker ps --format 'table {{.Names}}	{{.Image}}	{{.Status}}'
```

ps 默认只列运行中的容器；每一行是实例，不是一种镜像。需要盘点停止的实例时要显式加 --all。

[官方参考](https://docs.docker.com/reference/cli/docker/container/ls/)

### 找到 proof 项目中已经退出的实例 · 只读观察

```text
docker ps --all --filter label=com.docker.compose.project=proof --filter status=exited
```

两个不同的过滤键同时生效：项目标签缩小范围，status 排除其他状态。退出的一次性任务未必是故障，先看退出时间与退出码。

[官方参考](https://docs.docker.com/reference/cli/docker/container/ls/)

### 本机 proof-web 的镜像引用有无仓库摘要？ · 只读观察

```text
docker images --digests proof-web
```

按仓库名列出本机引用，DIGEST 是仓库摘要，不是 IMAGE ID。仅在本机构建的镜像可能显示 <none>；这条命令不查询远端标签。

[官方参考](https://docs.docker.com/reference/cli/docker/image/ls/)

## 单容器观察

### 截取最近十分钟的脱敏日志并对齐时间 · 只读观察

```text
docker logs --since 10m --tail 50 --timestamps proof-web
```

在日志驱动支持读取、且获准查看应用日志的前提下，取该时间窗内至多末尾 50 行。加时间戳但不跟随；空输出也可能只是这一段没有日志。

[官方参考](https://docs.docker.com/reference/cli/docker/container/logs/)

### 为已退出的校样任务记录结束时间和退出码 · 只读观察

```text
docker inspect --type container --format '{{.State.Status}} {{.State.FinishedAt}} {{.State.ExitCode}}' proof-export
```

先确认状态是 exited，再读后两项。FinishedAt 是容器进程的结束时间；退出码由进程的结束方式决定，不报告输出文件是否完整。

[官方参考](https://docs.docker.com/reference/cli/docker/inspect/)

### 把运行中容器的 CPU、内存放到同一份快照 · 只读观察

```text
docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' proof-web
```

--no-stream 取一次就返回。最后一项是内存用量 / 上限，不是两次采样；这个结果无法回答昨晚有无峰值。

[官方参考](https://docs.docker.com/reference/cli/docker/container/stats/)

### 只看这个 Linux 容器当前的进程号和程序名 · 只读观察

```text
docker top proof-web -eo pid,comm
```

对运行中的练习容器列进程，末尾是 Linux ps 的列选项，不列完整启动参数。看到程序名只能证明此时有该进程，不能证明它已就绪。

[官方参考](https://docs.docker.com/reference/cli/docker/container/top/)

### 只读容器 8080/TCP 对应的主机端口绑定 · 只读观察

```text
docker port proof-web 8080/tcp
```

参数是容器侧端口和协议，返回主机侧地址与端口；没有该发布映射时不能据此断言程序没在容器内监听。本命令不发应用请求。

[官方参考](https://docs.docker.com/reference/cli/docker/container/port/)

## 磁盘与挂载

### 不启动已退出的容器，找出其卷名和容器内路径 · 只读观察

```text
docker inspect --type container --format '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name .Destination}}{{end}}{{end}}' proof-export
```

每项 volume 挂载输出一行。即使进程不在运行，保留的容器对象仍可提供挂载记录；无输出不排除另有 bind 挂载。

[官方参考](https://docs.docker.com/reference/cli/docker/inspect/)

### 单独量出容器可写层相对镜像的变化量 · 只读观察

```text
docker inspect --type container --size --format '{{.SizeRw}}' proof-export
```

--size 请求计算大小，SizeRw 以字节表示容器层新增或改动文件的大小。卷不在这一层；读数小不能证明卷内没有文件。

[官方参考](https://docs.docker.com/reference/cli/docker/inspect/)

### 磁盘告警时先看 Docker 各类对象的占用 · 只读观察

```text
docker system df
```

按镜像、容器、本地卷、构建缓存等类别查看引擎统计。RECLAIMABLE 是引擎估算，不是主机文件系统当前的剩余空间，也不是处置建议。

[官方参考](https://docs.docker.com/reference/cli/docker/system/df/)

### 列出带 proof 项目标记的卷 · 只读观察

```text
docker volume ls --filter label=com.docker.compose.project=proof
```

按卷对象自己的标签过滤，不是按当前有无挂载来筛。项目也可能使用不带此标签的外部卷，仍需对照具体容器的 Mounts。

[官方参考](https://docs.docker.com/reference/cli/docker/volume/ls/)

### 按挂载记录中的名字核对卷对象 · 只读观察

```text
docker volume inspect --format '{{.Name}} {{.Driver}} {{.Scope}}' proof_pages
```

读出卷名、驱动和作用域；不会打开文件或验证卷内数据。退出容器与卷是不同对象，应分别记录证据。

[官方参考](https://docs.docker.com/reference/cli/docker/volume/inspect/)

## 网络查询

### 列出带 proof 项目标记的网络 · 只读观察

```text
docker network ls --filter label=com.docker.compose.project=proof
```

在获准的引擎上按网络标签筛选。这里的 DRIVER 是网络驱动；找不到未贴项目标签的外部网络，并不说明项目没用到它。

[官方参考](https://docs.docker.com/reference/cli/docker/network/ls/)

### 本机练习 bridge 网络当前列出了哪些容器？ · 只读观察

```text
docker network inspect --format '{{range .Containers}}{{println .Name}}{{end}}' proof_default
```

只打印该网络的容器端点名称，不显示地址或其他网络的成员。两个名字同时出现，也不能代替一次应用连通性验证。

[官方参考](https://docs.docker.com/reference/cli/docker/network/inspect/)

## Compose 项目

### 从选定的 Compose v2 配置中列出服务名 · 只读观察

```text
docker compose config --services
```

在已核对的本地项目目录中读取生效配置，不创建容器。列表按服务定义而非实例生成；服务名出现不表示它正在运行。

[官方参考](https://docs.docker.com/reference/cli/docker/compose/config/)

### 查看 Compose 配置解析出的镜像引用 · 只读观察

```text
docker compose config --images
```

每行一个镜像引用，适合核对标签变量展开后的结果，不必打印整份配置。这是配置视图，不确认已创建的实例采用了这些镜像。

[官方参考](https://docs.docker.com/reference/cli/docker/compose/config/)

### 按服务找回项目里也许已经退出的实例 · 只读观察

```text
docker compose ps --all export
```

在本项目中仅列 export 服务的容器，--all 包含已停止的实例。服务还未创建容器时，即使 config 能列出服务，也不一定有实例行。

[官方参考](https://docs.docker.com/reference/cli/docker/compose/ps/)

### 按服务汇总一小段带时间戳的日志 · 只读观察

```text
docker compose logs --timestamps --tail 15 web
```

限定 web 服务，从每个对应容器的可读日志各取至多 15 行，不持续跟随。保留行前实例标识，避免把不同副本的记录连成一次请求。

[官方参考](https://docs.docker.com/reference/cli/docker/compose/logs/)

### 核对现有 web 服务容器实际使用的镜像 · 只读观察

```text
docker compose images web
```

列的是已创建容器所用镜像，不是整个引擎的镜像库存，也不是配置文件中下一次要采用的镜像。项目与服务要与交接单一致。

[官方参考](https://docs.docker.com/reference/cli/docker/compose/images/)

## 获批的本地开发变更

### 获批后启动已有的本地预览容器 · 写入变更

```text
docker start proof-preview
```

写入变更。先核对本机开发端点、容器名和 Exited 状态，仅在已审批的单容器范围内操作。启动原容器会运行原应用，可能写入其卷；不是只读检查。

[官方参考](https://docs.docker.com/reference/cli/docker/container/start/)

### 在核准窗口停止本地预览容器 · 写入变更

```text
docker stop --timeout 30 proof-preview
```

写入变更，会中断服务。确认是获批的本地开发实例且应用可停；30 秒是给予进程退出的等待期限，不保证在途工作已落盘。

[官方参考](https://docs.docker.com/reference/cli/docker/container/stop/)

### 在许可的中断窗口重启同一个本地预览容器 · 写入变更

```text
docker restart --timeout 30 proof-preview
```

写入变更。仅限已确认可中断、已获批的本机开发实例；在停止阶段最多等待 30 秒后再启动同一容器。它不采用新镜像，返回后仍需单独确认应用就绪。

[官方参考](https://docs.docker.com/reference/cli/docker/container/restart/)

## 本地交付流程

### 把指定标签的示例镜像下载到本机 · 写入变更

```text
docker pull hello-world:latest
```

会联系 Docker Hub 并写入本机镜像存储，不启动容器。latest 是可移动标签，实际发布应核对批准的不可变摘要。

[官方参考](https://docs.docker.com/reference/cli/docker/image/pull/)

### 用可信教学 Dockerfile 构建新镜像 · 写入变更

```text
docker build -t academy-web:lesson ./academy-web
```

最后一个参数是构建上下文，不是容器名；排除凭据等不该进入上下文的文件。构建会执行 Dockerfile 的指令并可能联网，不等同于只读检查。

[官方参考](https://docs.docker.com/reference/cli/docker/buildx/build/)

### 从已有示例镜像创建一个隔离的演示进程 · 写入变更

```text
docker run --pull=never --network=none --name academy-hello hello-world:latest
```

要求本机已有该可信镜像且名字未被占用。run 创建并启动新容器；演示程序输出说明后退出，容器记录仍可在 ps -a 看到。

[官方参考](https://docs.docker.com/reference/cli/docker/container/run/)

### 在运行中的教学容器里查看 UTC 时间 · 只读观察

```text
docker exec academy-web date -u
```

假设获准查看的教学容器已运行且含 date。exec 新起一个进程，这条命令只读取时间；它不能用于已退出的容器。不要把任意 exec 都当作只读。

[官方参考](https://docs.docker.com/reference/cli/docker/container/exec/)

### 在获批项目中按配置启动本地 Web 服务 · 写入变更

```text
docker compose -p lesson -f compose.yaml up -d web
```

限已检查过的教学项目。默认可能连同依赖一起启动，并按配置创建或重建容器和网络。-d 是后台运行，不等于业务检查通过。

[官方参考](https://docs.docker.com/reference/cli/docker/compose/up/)
