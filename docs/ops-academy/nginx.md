# Nginx 命令速查

共 12 张卡片。配置检查不会替代业务探测。配置展开和日志可能含内部数据，不把整段原文交给无关人员。

仅用于教学和人工核对，学堂不执行命令。[打开网页手册](http://127.0.0.1:43123/?view=commands&tool=nginx)。

## 二进制与配置

### 只核对教学机上 nginx 二进制的版本 · 只读观察

```text
nginx -v
```

小写 v 只报本次调用的二进制版本。它不连接教学站点，也不能单独证明现有 master 的版本。

[官方参考](https://nginx.org/en/docs/switches.html)

### 核对构建时选择的模块和路径 · 只读观察

```text
nginx -V
```

大写 V 还报告编译器和 configure 参数。可核对构建选项，不代表模块或指令已在运行配置中启用；对外只引用所需项。

[官方参考](https://nginx.org/en/docs/switches.html)

### 确认本机二进制提供哪些开关 · 只读观察

```text
nginx -h
```

帮助列的是命令行选项，不是所有配置指令。遇到不同版本的示例，先确认本机支持的拼法。

[官方参考](https://nginx.org/en/docs/switches.html)

### 检查指定教学入口，不输出配置全文 · 变更预演

```text
nginx -t -p /srv/academy/nginx/ -c conf/nginx.conf
```

显式固定前缀及相对入口。-t 校验语法并尝试打开引用文件，不通知 master；通过不表示上游可用或候选版本已生效。

[官方参考](https://nginx.org/en/docs/switches.html)

### 让发布前检查仅报告错误，供流程读取退出状态 · 变更预演

```text
nginx -q -t -p /srv/academy/nginx/ -c conf/nginx.conf
```

-q 抑制配置测试的非错误消息。静默不等于成功，应读取 nginx 的退出状态；仍是检查，不是重载。

[官方参考](https://nginx.org/en/docs/switches.html)

### 只用摘要对照已审阅的整套候选配置 · 变更预演

```text
(set -o pipefail; nginx -T -p /srv/academy/nginx/ -c conf/nginx.conf | sha256sum)
```

仅限获准查看此配置的 Bash 会话。-T（1.9.2 起）把配置文件内容送入本地管道，不保存或转发全文。仅在管道成功时，与同一前缀、入口下已审阅的 SHA-256 摘要比对；相同不代表已经加载。只问能否通过检查就用 -t。

[官方参考](https://nginx.org/en/docs/switches.html)

## 固定路由回执

### 只读本地就绪路由的状态码 · 只读观察

```text
curl --noproxy '*' --max-time 2 -sS -o /dev/null -w '%{http_code}\n' -H 'Host: edge.academy.test' http://127.0.0.1:18080/ready
```

固定监听地址和 Host，只请求一次，丢弃响应正文。教学精确 location = /ready 自行返回 204，不检查上游。

[官方参考](https://nginx.org/en/docs/http/ngx_http_core_module.html#location)

### 区分本地就绪与经上游代理的只读回执 · 只读观察

```text
curl --noproxy '*' --max-time 2 -sS -o /dev/null -w '%{http_code}\n' -H 'Host: edge.academy.test' http://127.0.0.1:18080/api/item
```

只取教学目录样件的 HTTP 状态。/api/ 路由经 proxy_pass 访问固定上游；502 是检查代理链路的线索，不能据此判定上游进程已停止。

[官方参考](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass)

## 日志摘要

### 统计最近 20 个代理请求最终返回的状态 · 只读观察

```text
(set -o pipefail; tail -n 20 /srv/academy/nginx/logs/proxy-status.log | awk '{n[$1]++} END {for (s in n) print s, n[s]}')
```

Bash 管道成功才采信计数。本例专用 access_log 每行只含 $status 和 $upstream_status；只打印第一列各状态的计数。不是通用 combined 格式的列号，也不是某个固定时长窗口。

[官方参考](https://nginx.org/en/docs/http/ngx_http_log_module.html#log_format)

### 区分最终 502 与曾出现 502 的上游尝试 · 只读观察

```text
(set -o pipefail; tail -n 20 /srv/academy/nginx/logs/proxy-status.log | awk '{$1=""; if ($0 ~ /(^|[^0-9])502([^0-9]|$)/) n++} END {print n+0}')
```

仅适用上述教学双状态格式，Bash 管道失败则舍弃计数。去掉客户端状态后，在全部上游状态里找 502，每条请求至多计一次；重试后对客户端可能成功，且无可选上游时也可能记录 502。

[官方参考](https://nginx.org/en/docs/http/ngx_http_upstream_module.html#var_upstream_status)

### 只统计固定错误日志最近 20 行中的 error 级别条数 · 只读观察

```text
(set -o pipefail; tail -n 20 /srv/academy/nginx/logs/error.log | awk '/\[error\]/ {n++} END {print n+0}')
```

只输出计数，不复制原始消息。Bash 管道失败时不要把输出当作零事件。仅统计含 [error] 的行，不含 crit 等其他级别；与访问日志各自的最近 20 行并非同一批事件。应先核对读取成功、日志位置与记录级别。

[官方参考](https://nginx.org/en/docs/ngx_core_module.html#error_log)

## 审批与交接

### 在批准的变更窗口内应用已通过检查的教学配置 · 写入变更

```text
nginx -p /srv/academy/nginx/ -c conf/nginx.conf -s reload
```

真实变更。确认前缀、入口、PID 归属、审批及回退方案，对同一候选执行 -t 后才请求 reload。master 应用成功才启新 worker；旧 worker 排空。核对错误摘要及固定路由回执，不把失败自动升级为 restart。

[官方参考](https://nginx.org/en/docs/control.html)
