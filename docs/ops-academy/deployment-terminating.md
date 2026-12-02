# Deployment / Pod 显示 Terminating：先判断是谁在等谁

[从第一关开始](http://127.0.0.1:43123/?course=kubernetes#lesson-kubernetes-deployment-terminating) · [节点上的退出顺序](http://127.0.0.1:43123/?course=kubernetes#lesson-kubernetes-pod-shutdown) · [节点、存储与控制器](http://127.0.0.1:43123/?course=kubernetes#lesson-kubernetes-termination-blockers) · [流量与交接](http://127.0.0.1:43123/?course=kubernetes#lesson-kubernetes-terminating-traffic)。这些是可组合的常见现场，不是互斥的官方错误码。第三方控制器或存储驱动还可能有自己的清理协议。

**第一分钟先看三样：哪个对象、哪个 UID、哪个时间窗。** Deployment 没有一个叫 `Terminating` 的 phase。`kubectl get pods` 的 `STATUS` 也不是 Pod `status.phase` 的逐字复制。先读 Deployment 和具体 Pod 各自的 `metadata.deletionTimestamp`；值非空表示已进入删除流程，不代表进程已退出。优雅删除时该值可以是预期删除时间，而不是操作发起时刻；`AGE` 是对象年龄，不是卡住的时长。

| 现场或相似现象 | 第一条有区分度的证据 | 不要据此误判 |
| --- | --- | --- |
| 更新、回滚或滚动重启，旧 Pod 正常退出 | Deployment 本身无删除标记；Pod → RS → Deployment 的 owner UID 对得上；对比新旧 RS、修订和模板 | 不是 Deployment 本身正在被删；回滚也不是撤销一个 Pod 的删除 |
| 单纯缩容，或单个 Pod 驱逐后有替代者 | 缩容看期望副本下降且模板不变；驱逐看获准事件/工单和新旧 Pod UID | 新 UID 不等于新版本；新 Pod 正常运行不证明旧节点已完成清理 |
| 正常宽限期 / `preStop` 还在执行 | 查实际 Pod 的 grace，结合节点开始处理时刻、钩子开始/结束记录 | 默认 30 秒可配置，`preStop` 和应用退出共用预算，不是各有完整一份 |
| 钩子失败、PID 1 未向子进程转发信号、应用等待收尾 | 分别找钩子失败事件、进程层信号证据、在途任务/连接及应用关闭日志 | 不能从“刚好等了 30 秒”、没有一行日志或退出码 137 唯一断定原因 |
| 普通多容器与原生 sidecar 的退出顺序不同 | 看 Pod 声明中 sidecar 是否是带 `restartPolicy: Always` 的 init 容器，核实集群版本与容器状态 | 普通容器写在 YAML 最后一行不等于它一定最后退出 |
| kubelet 或运行时在退出过程中重启/报错 | 节点进程重启时刻、CRI 停容器回执与同一个 Pod UID | 原有退出流程可能重试；控制面显示时间不是硬性的物理关停保证 |
| 节点失联、关机情况不明或 kubelet 无法回报 | Node Ready、Lease 更新时间、最后一个可信的运行时/基础设施记录 | `Unknown` 表示观测中断，不等于已经断电，更不是可以转交独占写入权的证明 |
| Pod 上有 finalizer；负责它的控制器未确认清理 | 查 **Pod 本身**的 finalizer、对应控制器状态与其外部清理条件 | finalizer 存在是线索，不是错误本身。先找负责人，不手工移除保护 |
| 卷卸载、设备分离、替代 Pod 的挂载冲突 | 分清旧节点 unmount、存储控制器 detach 及新节点 attach；对齐 Pod UID、卷和节点 | 新 Pod 的 `Multi-Attach` 不是旧进程仍在跑的证明。PVC/PV 的保护也不等于 Pod 有该 finalizer |
| 删除 Deployment：前台级联、后台级联或自定义清理 | 看 **Deployment 自身**的删除标记和 finalizers，检查 RS 的 ownerReferences、`blockOwnerDeletion` 和实际删除策略 | 前台可能等阻塞依赖；后台父对象可以先消失。两者都不是“所有进程和数据卷已安全移交”的回执 |
| 整个 namespace 处于 Terminating | 查 namespace 自身的删除条件、剩余资源、API 发现错误或资源控制器未收尾 | 不能把 namespace 的阻塞直接归到某个 Deployment 的 preStop |
| PDB 拒绝驱逐 / 新副本 Pending 或未达可用条件 | 先确认有无删除标记；读 eviction 拒绝原因，或新 Pod 事件、`maxSurge` / `maxUnavailable` / `minReadySeconds` | “删不下去”与“已经开始删除但退不完”不是同一阶段。PDB 不像限制 eviction API 那样直接拦截 Deployment 控制器滚动更新 |
| 正在排流量，终止端点仍可见或旧连接仍有请求 | EndpointSlice 的 `targetRef.uid`、`ready/serving/terminating`，结合该节点实际数据面、网关连接建立时间与请求日志 | 端点状态变化不是所有节点已同步。HTTP keep-alive 上的新请求不必是新 TCP 连接，Local 策略还有有条件的终止端点回退 |
| `rollout status` 的旧副本提示 / 超时 / 成功 | 对齐 `.metadata.generation` 与 `.status.observedGeneration`，再看 replicas、updated、available 和逐 Pod 的删除标记 | `old replicas are pending termination` 是计数提示；客户端超时不取消发布，返回成功也不是逐节点停进程证明 |

## 从只读命令取证，不在题里“修”生产

虚构命名空间 `training`；仅由**已授权**人员在对应现场查证。示例输出不要把内部名字、日志原文或配置提交到 Git。

```bash
# 分别检查父对象和特定旧 Pod。labels 只用来筛选；控制关系核对 UID。
kubectl -n training get deployment lantern -o wide
kubectl -n training get rs -l app=lantern
kubectl -n training get pod -l app=lantern -o custom-columns='NAME:.metadata.name,UID:.metadata.uid,NODE:.spec.nodeName,PHASE:.status.phase,DELETE-AT:.metadata.deletionTimestamp'
kubectl -n training describe pod lantern-old
kubectl -n training events --for pod/lantern-old
# 正常 selector Service 的后端（不代表每个节点都已经同步）
kubectl -n training get endpointslices -l kubernetes.io/service-name=lantern -o yaml
```

如果看不到节点或存储侧数据，记为**未知**并交给对应维护者。不要仅凭等待时间、旧资源消失或新 Pod 已 Ready 就强删、去除 finalizer、强行分离卷或宣告切换安全。发生异常时把已确认事实、未确认环节、对应对象 UID 和下一项只读核查一起交班。

官方文档：[Pod 终止流程](https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/) · [Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Finalizers](https://kubernetes.io/docs/concepts/overview/working-with-objects/finalizers/) · [垃圾回收](https://kubernetes.io/docs/concepts/architecture/garbage-collection/) · [EndpointSlice](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/) · [中断与预算](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/)。
