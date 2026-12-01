# 一个操作者一个本机实例

YX 不在同一个 Daemon 里混放不互信用户的工程。运维人员为每个操作者创建一个独立 Compose project：不同回环端口、Basic 密码、内部 bearer、项目数据卷、凭据卷和网络。请求先在实例网关做认证，读、写和诊断只进入该实例的 Daemon；两个实例的项目名可以相同。

从仓库根，在有 Docker 管理权限的终端运行：

```bash
python3 -I deploy/yx/instances.py up studio-a --port 43401
python3 -I deploy/yx/instances.py up studio-b --port 43402
python3 -I deploy/yx/instances.py status studio-a --port 43401
python3 -I deploy/yx/instances.py stop studio-b --port 43402
```

`up` 输出本机入口以及在**私人终端**查看该实例密码的命令（不输出密码）。`stop` 保留卷，重新 `up` 可恢复。标签只能由运维人员决定，不得来自未经授权的 Web 参数；`yx-user-` 前缀防止误操作默认 `yx` 项目。不要复用一个标签给不同的人，不要共享 Basic 密码，不要把任一用户加入 Docker 组。每个实例是独立的本地工作台，此模式没有公网入口、统一注册、跨设备登录或单个实例内的角色权限。

## 已验证的边界

[双实例集成测试](../../deploy/yx/test_instances.py) 使用两个临时真容器组、两个无效测试模型连接（仅存设置，不推理），在两侧各创建同名游戏与各自的标记文件：

- A 的凭据访问 B 的项目列表、文件内容、提供方配置、诊断导出、文件写入都返回 `401`，反向也相同。
- 用 A 自己的凭据访问本实例，并指定 B 已知的项目/文件、写入目标或提供方 ID，均返回 `404`；A 列表中只有自己的项目。检查两个 Daemon 的实际挂载及网桥 ID 不共享。
- 复跑命令：`python3 -IB deploy/yx/test_instances.py -v`。要求 Docker、Compose 与镜像构建条件。只销毁测试创建并确认无碰撞的随机 project/卷/镜像，不操作用户实例。

**不是作业沙箱。** 同一实例内有权执行代码的 Agent/插件或构建仍以 Daemon 所属用户工作，可能读取本实例的项目和模型凭据；宿主与 Docker 管理员也不在这个权限边界内。不能因此将 P3-17 的逐任务文件/出站网络/资源隔离标为完成。
