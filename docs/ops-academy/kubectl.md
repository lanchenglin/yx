# kubectl 命令速查

共 43 张卡片。命令仅用于教学和人工核对，不在学堂内执行。

第一次学回滚，建议先读[恢复到 revision 12 的完整步骤](rollout.md)。也可以打开[本机可搜索手册](http://127.0.0.1:43123/?view=kubectl)。

## 工作范围与权限

### 我现在指向哪个上下文？ · 只读观察

```bash
kubectl config current-context
```

只读本机 kubeconfig，输出当前 context 名。它不验证集群可达性；名称与本次维护目标不符就先停下。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_current-context/)

### 核对上下文里的集群、身份和默认命名空间 · 只读观察

```bash
kubectl config get-contexts
```

在本地表格里找到带 * 的行，对照 CLUSTER、AUTHINFO 和 NAMESPACE。AUTHINFO 是配置中的身份名，不是权限清单。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_get-contexts/)

### 单独读出当前上下文配置的命名空间 · 只读观察

```bash
kubectl config view --minify -o jsonpath='{.contexts[0].context.namespace}'
```

--minify 只保留当前 context 用到的配置，JSONPath 只取 namespace。空输出表示未显式设置；对命名空间资源，不传 -n 时默认用 default。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_view/)

### 只给这一次查询指定上下文和命名空间 · 只读观察

```bash
kubectl get deployment/catalog-api --context=training-context -n training
```

把 training-context 换成已核对的教学上下文；--context 指定集群和身份，-n 指定命名空间。两者都不改本机默认值。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 确认当前身份能否修改这个 Deployment · 只读观察

```bash
kubectl auth can-i patch deployments.apps/catalog-api -n training
```

向 API 查询对该对象执行 patch 的授权，不修改对象。no 就联系维护者；yes 不代表已获发布审批，也不能保证通过准入校验。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_auth/kubectl_auth_can-i/)

### 区分全局选项和子命令自己的参数 · 只读观察

```bash
kubectl options
```

在本机查所有子命令继承的选项，如 --context、--namespace。若想查 logs 的 --previous 等专用参数，改看 kubectl logs --help。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_options/)

## 查询、筛选与输出

### 找到 Pod 的完整名称和所在节点 · 只读观察

```bash
kubectl get pods -n training -o wide
```

-o wide 在常规表格外列出 Pod IP、NODE 等。记下 NAME 供 describe 和 logs 使用；Running 但 READY 为 0/1 的 Pod 尚未就绪。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 先确认 Pod 上实际使用的标签键值 · 只读观察

```bash
kubectl get pods -n training --show-labels
```

--show-labels 把全部标签显示在最后一列，不增删标签。先确认应用使用的是 app 还是 app.kubernetes.io/name，再编写选择器。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 按应用标签选 Pod，并排查看模板哈希 · 只读观察

```bash
kubectl get pods -n training -l app=catalog-api -L pod-template-hash
```

小写 -l 筛出标签匹配的 Pod；大写 -L 把指定标签加为一列。发布期间可据哈希区分不同模板的副本；哈希不是修订号。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 找出应用中仍处于 Pending 的 Pod · 只读观察

```bash
kubectl get pods -n training -l app=catalog-api --field-selector=status.phase=Pending
```

-l 和 --field-selector 同时生效；后者比较 Pod 的 API 字段，不是表格里的任意列。CrashLoopBackOff 是容器等待原因，不是 Pod phase。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 持续观察新旧 Pod 的就绪变化 · 只读观察

```bash
kubectl get pods -n training -l app=catalog-api --watch
```

--watch 先列当前结果，再输出后续变化；留意 NAME 和 READY。Ctrl+C 仅结束本地观察，不会暂停 Deployment 发布。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 逐行取出模板里的容器名和镜像 · 只读观察

```bash
kubectl get deployment/catalog-api -n training -o jsonpath='{range .spec.template.spec.containers[*]}{.name}{"="}{.image}{"\n"}{end}'
```

range 遍历常规容器，每行输出 名称=镜像，可用来确认 set image 的容器名。这是期望模板，不代表每个运行中副本都已换镜像。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 对照发布时间，找到刚创建的 Pod · 只读观察

```bash
kubectl get pods -n training -l app=catalog-api --sort-by=.metadata.creationTimestamp
```

--sort-by 按对象创建时间升序排列，最新的在末尾。容器在原 Pod 内重启不会重置 Pod 的创建时间，别把这一列当重启时间。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 预演只给 Deployment 本身添加排查标签 · 变更预演

```bash
kubectl label deployment/catalog-api -n training review=training --dry-run=server -o yaml
```

在返回的 metadata.labels 核对 review；它不是 Pod 模板标签。请求需要集群访问和写权限，但不持久化；同名标签已有不同值时默认拒绝覆盖。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_label/)

## 事件与日志诊断

### 副本没有就绪时，先看 Deployment 的总体情况 · 只读观察

```bash
kubectl describe deployment/catalog-api -n training
```

对照 Replicas、Conditions 和新旧 ReplicaSet：期望数与可用数有差距时，再去具体 Pod 查原因。Deployment 的 Events 不包含所有子 Pod 的事件。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_describe/)

### 区分调度、拉镜像和就绪探针问题 · 只读观察

```bash
kubectl describe pod/catalog-api-6c8b7dbdc9-7qj2m -n training
```

把示例 Pod 名换成 get pods 返回的完整名称。先看 Node 和容器 State，再读 Events 的 Reason、Message；调度失败时容器可能根本没有日志。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_describe/)

### 只看一个 Pod 近期的警告事件 · 只读观察

```bash
kubectl events -n training --for pod/catalog-api-6c8b7dbdc9-7qj2m --types=Warning
```

--for 用实际 Pod 名限定对象，--types 只留 Warning。事件有保留期限且可能合并；空结果不等于该 Pod 从未出错。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_events/)

### 把应用日志和告警时间对齐 · 只读观察

```bash
kubectl logs catalog-api-6c8b7dbdc9-7qj2m -n training -c api --since=15m --tail=100 --timestamps
```

换成实际 Pod 名；-c api 选应用容器而非边车。只读最近 15 分钟、最多末尾 100 行，并给每行加时间戳。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/)

### 容器重启后查看上一次退出前的输出 · 只读观察

```bash
kubectl logs catalog-api-6c8b7dbdc9-7qj2m -n training -c api --previous --tail=80
```

换成实际 Pod 名；--previous 指同一 Pod 内 api 容器的上一个实例，--tail=80 只取末尾。旧 Pod 被替换或日志没有保留时，不一定可取。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/)

### 观察一个请求到来时新写入的日志 · 只读观察

```bash
kubectl logs catalog-api-6c8b7dbdc9-7qj2m -n training -c api --tail=20 --follow
```

换成实际 Pod 名；先读末尾 20 行，再随 --follow 接收新行。Ctrl+C 只关闭日志流；Pod 被替换后须重新选 Pod。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/)

### 判断最近的错误来自哪个副本 · 只读观察

```bash
kubectl logs -n training -l app=catalog-api -c api --tail=10 --prefix
```

-l 选中多个 Pod，-c 要求它们都有名为 api 的容器。每个日志流最多取末尾 10 行；--prefix 标出 Pod/容器，输出不是全局时间线。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/)

## 资源与服务观察

### 找出近期 CPU 用量最高的应用副本 · 只读观察

```bash
kubectl top pod -n training -l app=catalog-api --sort-by=cpu
```

--sort-by=cpu 把 CPU 用量较高的 Pod 放在前面。读数来自资源指标 API（通常由 Metrics Server 提供），不是历史峰值；缺少指标不等于用量为零。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_top/kubectl_top_pod/)

### 区分 CPU、内存是应用还是边车在用 · 只读观察

```bash
kubectl top pod catalog-api-6c8b7dbdc9-7qj2m -n training --containers
```

换成实际 Pod 名；--containers 按容器拆分近期用量。CPU 的 100m 相当于 0.1 核；读数不是 requests 或 limits，新 Pod 也可能暂时没有样本。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_top/kubectl_top_pod/)

### 查看卷声明是否已绑定 · 只读观察

```bash
kubectl get pvc -n training
```

PVC 是持久卷声明。查看 STATUS、VOLUME 和 STORAGECLASS；Bound 表示已绑定到卷，不证明 Pod 已挂载成功，CAPACITY 也不是剩余空间。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 跟进一直 Pending 的卷声明 · 只读观察

```bash
kubectl describe pvc/catalog-data -n training
```

把 catalog-data 换成列表中的声明名。对照 StorageClass 和 Events：等待首个消费者与供应存储失败的消息不同，不要仅凭 Pending 判定磁盘故障。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_describe/)

### 核对 Service 选了谁、转发到哪个端口 · 只读观察

```bash
kubectl describe service/catalog-api -n training
```

对照 Selector 与 Pod 标签，再看 Port（服务入口）及 TargetPort（后端端口名或端口号）。有 ClusterIP 不等于已有可用后端。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_describe/)

### 找齐一个 Service 的 EndpointSlice · 只读观察

```bash
kubectl get endpointslices.discovery.k8s.io -n training -l kubernetes.io/service-name=catalog-api
```

按 Service 名标签查，而非猜切片名。一个 Service 可对应多个切片；检查各行的地址类型、端口与端点，不能只取第一行。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 逐个核对切片中的后端地址和就绪标记 · 只读观察

```bash
kubectl get endpointslices -n training -l kubernetes.io/service-name=catalog-api -o jsonpath='{range .items[*].endpoints[*]}{.addresses[0]}{"\t"}{.conditions.ready}{"\n"}{end}'
```

range 遍历所有匹配切片的端点；每行显示该端点的首个地址与 ready。即使标为 true，也不能代替从客户端验证网络和应用响应。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 手动扩容前判断是否已有自动伸缩器 · 只读观察

```bash
kubectl get hpa -n training
```

看 REFERENCE 是否指向 Deployment/catalog-api，而不是按 HPA 名猜测。对照 TARGETS、MINPODS 和 MAXPODS；有 HPA 时应先协调伸缩策略。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

## Deployment 发布控制

### 回退前列出仍保留的修订号 · 只读观察

```bash
kubectl rollout history deployment/catalog-api -n training
```

REVISION 是 Deployment 的修订号，不是镜像标签。历史受保留策略限制，CHANGE-CAUSE 也可能为空；选定目标后再查看该修订的模板。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_history/)

### 确认修订 12 到底用了哪个镜像 · 只读观察

```bash
kubectl rollout history deployment/catalog-api -n training --revision=12
```

--revision=12 展开该修订的 Pod 模板，可对照容器、镜像和配置引用；不会切换版本。若 12 不在保留历史中，就不能据此回退。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_history/)

### 让 API 服务器预演回退到修订 12 · 变更预演

```bash
kubectl rollout undo deployment/catalog-api -n training --to-revision=12 --dry-run=server
```

先查 history 确认目标；--dry-run=server 需要访问集群并具备相应写权限，但服务器不持久化回退。通过预演不表示旧镜像一定能拉取或就绪。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_undo/)

### 将 Pod 模板实际回退到已核准的修订 12 · 写入变更

```bash
kubectl rollout undo deployment/catalog-api -n training --to-revision=12
```

先查 history 和 history --revision=12，核对镜像并获批后再写入。--to-revision 指定恢复的模板，不回退数据库或外部配置；随后用 rollout status 观察。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_undo/)

### 退回上一条保留的修订，而非指定编号 · 写入变更

```bash
kubectl rollout undo deployment/catalog-api -n training
```

不传 --to-revision 会实际恢复上一修订的 Pod 模板，不是预演，也不是寻找最近的健康版本。先查 history；若可能有并发发布，改用核准的明确编号。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_undo/)

### 最多用五分钟等待最新发布完成 · 只读观察

```bash
kubectl rollout status deployment/catalog-api -n training --timeout=5m
```

默认跟踪最新修订，中途有新发布会转而跟踪它。--timeout=5m 或 Ctrl+C 只结束客户端等待，不会暂停、取消或回退集群里的发布。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/)

### 只验收指定修订，防止误报下一次发布成功 · 只读观察

```bash
kubectl rollout status deployment/catalog-api -n training --revision=16 --timeout=5m
```

--revision=N 锁定要验收的当前修订，例中已核实回滚后的新修订为 16，不是 undo 所选的历史修订 12。若它已被别的修订取代，命令报错而不改看新版本；查历史模板应使用 history。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/)

### 保持镜像配置不变，按部署策略重建副本 · 写入变更

```bash
kubectl rollout restart deployment/catalog-api -n training
```

只给这个 Deployment 的 Pod 模板写入重启时间，触发控制器替换 Pod，并非重启容器进程。先确认策略、可用容量和维护窗口，再看 rollout status。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart/)

### 暂停 Deployment 推进模板变更 · 写入变更

```bash
kubectl rollout pause deployment/catalog-api -n training
```

写入暂停标志，不会停止已有 Pod 或撤销已发生的替换。暂停期间可累积模板变更；如需回退，应先核对待生效的变更，暂停状态不能直接 undo。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_pause/)

### 核对暂停期间的变更后，恢复发布 · 写入变更

```bash
kubectl rollout resume deployment/catalog-api -n training
```

清除该 Deployment 的暂停标志，让控制器按当前模板继续推进；暂停期间累积的改动可能一起发布。resume 返回不代表就绪，需另查 status。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_resume/)

## 发布预演与变更

### 对照清单将产生的差异，正确解释退出码 · 变更预演

```bash
kubectl diff -n training -f ./catalog-api.yaml
```

-f 指向教学 Deployment 清单。对比在线对象与试应用结果，需访问集群并具备相应读写权限，但不持久化。退出码 0＝无差异，1＝有差异，>1＝kubectl 或 diff 出错。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_diff/)

### 在提交清单前检查服务器会接受什么 · 变更预演

```bash
kubectl apply -n training -f ./catalog-api.yaml --dry-run=server -o yaml
```

清单应指向 training 的 catalog-api。服务器按实际授权和准入规则处理，-o yaml 展示拟写入对象但不保存。它不是离线检查，也不验证后续调度、拉镜像或就绪。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/)

### 只更新模板中 api 容器的镜像 · 写入变更

```bash
kubectl set image deployment/catalog-api -n training api="${CATALOG_IMAGE:?请先设置已核准的镜像引用}"
```

在 sh/bash 中先将 CATALOG_IMAGE 设为已核准、可拉取的完整镜像引用，未设值会中止。api 是容器名；此命令写入模板。GitOps 管理时应改声明源并由控制器同步。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_set/kubectl_set_image/)

### 仅在期望副本仍为 2 时扩至 3 · 写入变更

```bash
kubectl scale deployment/catalog-api -n training --current-replicas=2 --replicas=3
```

--current-replicas 校验当前期望值，不是 Ready 数；不符则拒绝写入。--replicas 指定新期望值。先确认容量，并与 HPA、GitOps 管理方协调，避免被自动改回。

[官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_scale/)
