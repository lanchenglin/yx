import type { CommandCard } from '../kubectl-reference.js';

const docs = 'https://nginx.org/en/docs/';
const switches = `${docs}switches.html`;
const fixedConfig = '-p /srv/academy/nginx/ -c conf/nginx.conf';
const access = '/srv/academy/nginx/logs/proxy-status.log';
const errors = '/srv/academy/nginx/logs/error.log';
// Loopback only. The fixed Host selects the training server without relying on DNS.
const status = "curl --noproxy '*' --max-time 2 -sS -o /dev/null -w '%{http_code}\\n' -H 'Host: edge.academy.test' http://127.0.0.1:18080";

export const nginxReference: CommandCard[] = [
  {
    id: 'nginx-version', group: '二进制与配置', task: '只核对教学机上 nginx 二进制的版本',
    command: 'nginx -v', effect: 'read',
    detail: '小写 v 只报本次调用的二进制版本。它不连接教学站点，也不能单独证明现有 master 的版本。', source: switches,
  },
  {
    id: 'nginx-build', group: '二进制与配置', task: '核对构建时选择的模块和路径',
    command: 'nginx -V', effect: 'read',
    detail: '大写 V 还报告编译器和 configure 参数。可核对构建选项，不代表模块或指令已在运行配置中启用；对外只引用所需项。', source: switches,
  },
  {
    id: 'nginx-help', group: '二进制与配置', task: '确认本机二进制提供哪些开关',
    command: 'nginx -h', effect: 'read',
    detail: '帮助列的是命令行选项，不是所有配置指令。遇到不同版本的示例，先确认本机支持的拼法。', source: switches,
  },
  {
    id: 'nginx-config-test', group: '二进制与配置', task: '检查指定教学入口，不输出配置全文',
    command: `nginx -t ${fixedConfig}`, effect: 'preview',
    detail: '显式固定前缀及相对入口。-t 校验语法并尝试打开引用文件，不通知 master；通过不表示上游可用或候选版本已生效。', source: switches,
  },
  {
    id: 'nginx-quiet-test', group: '二进制与配置', task: '让发布前检查仅报告错误，供流程读取退出状态',
    command: `nginx -q -t ${fixedConfig}`, effect: 'preview',
    detail: '-q 抑制配置测试的非错误消息。静默不等于成功，应读取 nginx 的退出状态；仍是检查，不是重载。', source: switches,
  },
  {
    id: 'nginx-config-digest', group: '二进制与配置', task: '只用摘要对照已审阅的整套候选配置',
    command: `(set -o pipefail; nginx -T ${fixedConfig} | sha256sum)`, effect: 'preview',
    detail: '仅限获准查看此配置的 Bash 会话。-T（1.9.2 起）把配置文件内容送入本地管道，不保存或转发全文。仅在管道成功时，与同一前缀、入口下已审阅的 SHA-256 摘要比对；相同不代表已经加载。只问能否通过检查就用 -t。', source: switches,
  },
  {
    id: 'nginx-ready-status', group: '固定路由回执', task: '只读本地就绪路由的状态码',
    command: `${status}/ready`, effect: 'read',
    detail: '固定监听地址和 Host，只请求一次，丢弃响应正文。教学精确 location = /ready 自行返回 204，不检查上游。', source: `${docs}http/ngx_http_core_module.html#location`,
  },
  {
    id: 'nginx-proxy-status', group: '固定路由回执', task: '区分本地就绪与经上游代理的只读回执',
    command: `${status}/api/item`, effect: 'read',
    detail: '只取教学目录样件的 HTTP 状态。/api/ 路由经 proxy_pass 访问固定上游；502 是检查代理链路的线索，不能据此判定上游进程已停止。', source: `${docs}http/ngx_http_proxy_module.html#proxy_pass`,
  },
  {
    id: 'nginx-client-status-counts', group: '日志摘要', task: '统计最近 20 个代理请求最终返回的状态',
    command: `(set -o pipefail; tail -n 20 ${access} | awk '{n[$1]++} END {for (s in n) print s, n[s]}')`, effect: 'read',
    detail: 'Bash 管道成功才采信计数。本例专用 access_log 每行只含 $status 和 $upstream_status；只打印第一列各状态的计数。不是通用 combined 格式的列号，也不是某个固定时长窗口。', source: `${docs}http/ngx_http_log_module.html#log_format`,
  },
  {
    id: 'nginx-upstream-status', group: '日志摘要', task: '区分最终 502 与曾出现 502 的上游尝试',
    command: `(set -o pipefail; tail -n 20 ${access} | awk '{$1=""; if ($0 ~ /(^|[^0-9])502([^0-9]|$)/) n++} END {print n+0}')`, effect: 'read',
    detail: '仅适用上述教学双状态格式，Bash 管道失败则舍弃计数。去掉客户端状态后，在全部上游状态里找 502，每条请求至多计一次；重试后对客户端可能成功，且无可选上游时也可能记录 502。', source: `${docs}http/ngx_http_upstream_module.html#var_upstream_status`,
  },
  {
    id: 'nginx-error-count', group: '日志摘要', task: '只统计固定错误日志最近 20 行中的 error 级别条数',
    command: `(set -o pipefail; tail -n 20 ${errors} | awk '/\\[error\\]/ {n++} END {print n+0}')`, effect: 'read',
    detail: '只输出计数，不复制原始消息。Bash 管道失败时不要把输出当作零事件。仅统计含 [error] 的行，不含 crit 等其他级别；与访问日志各自的最近 20 行并非同一批事件。应先核对读取成功、日志位置与记录级别。', source: `${docs}ngx_core_module.html#error_log`,
  },
  {
    id: 'nginx-authorized-reload', group: '审批与交接', task: '在批准的变更窗口内应用已通过检查的教学配置',
    command: `nginx ${fixedConfig} -s reload`, effect: 'change',
    detail: '真实变更。确认前缀、入口、PID 归属、审批及回退方案，对同一候选执行 -t 后才请求 reload。master 应用成功才启新 worker；旧 worker 排空。核对错误摘要及固定路由回执，不把失败自动升级为 restart。', source: `${docs}control.html`,
  },
];
