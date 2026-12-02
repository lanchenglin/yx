# 发布值班练习：把 Deployment 恢复到 revision 12

对象为**虚构**的 `training/catalog-api`。这是运维学堂的练习材料，不需要 kubeconfig，不触发集群操作。上手入口：[按 rollout 筛选的命令手册](http://127.0.0.1:43123/?view=kubectl&q=rollout) · [Kubernetes 练习](http://127.0.0.1:43123/?course=kubernetes)。

| 步骤 | 示例 | 该看什么 |
| --- | --- | --- |
| 1．确认目标（只读） | `kubectl config current-context`；`kubectl -n training get deployment/catalog-api` | 确认集群、命名空间、对象、维护窗口及负责人，不把 context 名或权限当成审批。 |
| 2．查历史（只读） | `kubectl -n training rollout history deployment/catalog-api` | 确认 12 还在保留的历史里。历史不完整时先查声明仓库或发布记录，不能拿最近可见编号代替。 |
| 3．查具体模板（只读） | `kubectl -n training rollout history deployment/catalog-api --revision=12` | 核对容器、镜像、关键环境配置引用与预期。这里不是完整的数据库或整个 Deployment 历史备份。 |
| 4．预演（可选） | `kubectl -n training rollout undo deployment/catalog-api --to-revision=12 --dry-run=server` | 仍需访问 API 和相应权限，但本次预演不持久化修改，不会验证旧镜像真的能启动。 |
| 5．实际回滚（写入） | `kubectl -n training rollout undo deployment/catalog-api --to-revision=12` | 只在核准后提交。恢复历史 Pod 模板，不恢复数据库、PVC 数据、独立 ConfigMap 内容或副本数。`rolled back` 不等于 Pod 已经可用。 |
| 6．观察（只读） | `kubectl -n training rollout status deployment/catalog-api --timeout=5m` | 完成即退出；若有其他发布，本命令默认可能转而跟踪最新版本。 |
| 7．复核（只读） | `kubectl -n training describe deployment/catalog-api`；`kubectl -n training events --for deployment/catalog-api` | 结合 ReplicaSet、Pod 的就绪和事件，再走一次获准的业务检查。若有 GitOps，按团队流程同步声明源。 |

**三个时钟不要混：**

- **20 秒完成：** 即使指定 5 分钟，只要 kubectl 观察到本次 Deployment 完成，就以成功返回，不会等满。仅看新 Pod 全部 Ready 还不够：例如 `minReadySeconds` 尚未满足，或仍有旧副本计入非终止的副本数，尚不能签收。反过来，`rollout status` 成功也不是逐节点确认每个旧进程退出；见[Terminating 排障分流](deployment-terminating.md)。
- **5 分钟仍未完成：** 本地 watch 超时并非零退出，**不暂停、不取消、不自动再回滚**。先只读复查；控制器可能稍后成功，也可能仍受阻。
- **控制器报告 `ProgressDeadlineExceeded`：** 这是 Deployment 自身的进度条件，不是 `kubectl --timeout` 设置。控制器不会仅因报告这个条件就自动回到上一个版本。

**并发发布时：** 回滚恢复的是 revision **12 的模板**，并非把当前修订号永久拨回 12。先重新读取历史，确认本次新修订和模板；例如实际为 16，才用 `kubectl -n training rollout status deployment/catalog-api --revision=16 --timeout=5m`。不要假设一定是 16。若别的修订替换了它，固定修订的观察会报错，而不会替其他版本签收。

**几个容易混淆的动作：** `history` 查过去，`status` 看进展，`undo` 恢复历史模板，`restart` 依照当前模板滚动重建，`pause` 暂停发布推进而非停止容器，`resume` 继续推进而非撤销变更。暂停的 Deployment 不能直接回滚；先核对暂停中积累的改动，并与发布负责人协调下一步。

官方参考：[Deployment 回滚与完成条件](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [history](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_history/) · [undo](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_undo/) · [status](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/)。
