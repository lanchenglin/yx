import type { Course } from '../types.js';

const docs = 'https://nginx.org/en/docs/';
const config = '-p /srv/academy/nginx/ -c conf/nginx.conf';
const check = `nginx -t ${config}`;
const reload = `nginx ${config} -s reload`;

export default {
  id: 'nginx',
  title: 'Nginx：跟一条请求走完值班交接',
  intro: '固定教学实例监听 127.0.0.1:18080，站点名为 edge.academy.test。材料均为合成终端回放，不连接站点。先认清二进制和配置，再解释路由与日志，最后判断是否到了获准重载的时机。',
  lessons: [
    {
      id: 'nginx-config-check', title: '这份配置能通过检查吗？',
      goal: '按问题选择 -v、-V、-t 或 -T，分清二进制版本、磁盘配置与正在服务的配置。',
      notes: [
        '本课固定用同一 nginx 二进制、前缀 /srv/academy/nginx/ 和入口 conf/nginx.conf。-v 报这个二进制的版本；-V 还列编译器与构建参数。二者都不向运行中的 master 查询版本。',
        '-t 检查语法并尝试打开配置引用的文件，不切换 worker。-T 自 1.9.2 起可用：做同样检查，还把配置文件内容（包括 include 的文件）写到标准输出。只需通过与否时用 -t；不要将 -T 全文贴进工单。',
      ],
      sources: [{ label: 'Nginx 命令行选项：前缀、配置检查及版本边界', url: `${docs}switches.html` }],
      questions: [
        {
          id: 'nginx-version-only', kind: 'command', stem: '交接单只缺「本机准备调用的 nginx 版本号」，不需要配置内容或编译参数。哪条输出最少？',
          choices: [
            ['nginx -V', '适合核对编译器、模块构建选项；填版本号不需要这些构建信息。'],
            ['nginx -v', '小写 v 只报告二进制版本，足够填写这一栏；它不证明正在运行的进程使用同一二进制。'],
            [check, '这是校验教学配置时用的，不会给出用于盘点的产品版本。'],
            ['nginx -h', '帮助列出本机支持的选项，适合核对开关拼法，范围超过版本盘点。'],
          ], answer: 1,
        },
        {
          id: 'nginx-test-meaning', kind: 'output', stem: '值班记录只包含下面这次调用。此时能签字确认哪一项？',
          evidence: `合成终端\n$ ${check}\nnginx: the configuration file /srv/academy/nginx/conf/nginx.conf syntax is ok\nnginx: configuration file /srv/academy/nginx/conf/nginx.conf test is successful`,
          choices: [
            ['新 worker 已经接手请求', '这是重载后的进程交接检查项；本次调用没有发重载信号。'],
            ['上游已经能返回预期内容', '这需要一次路由到上游的业务回执；配置检查不会发送该请求。'],
            ['所有有效指令的文本已经归档', '授权审阅包含文件时才可能需要 -T 的文本；-t 没有输出这些内容。'],
            ['这份磁盘配置在本次检查身份下通过了测试', '最后一行表示语法和所需的文件打开检查通过；不是运行态或端到端可用性证明。'],
          ], answer: 3,
        },
        {
          id: 'nginx-minimal-evidence', kind: 'case', stem: '公共工单只问候选配置是否通过检查。配置里还有站点内部细节，交接人该附什么？',
          choices: [
            ['记录入口、检查时间、退出状态和脱敏结论', '用 -t 对准指定入口，记录足以复核的结论；失败时只摘必要的脱敏错误类别。'],
            ['收集 -T 的完整标准输出', '展开 include 适合受限环境中逐项对照候选指令，却会为这张工单额外暴露配置内容。'],
            ['只附 -V 的构建参数', '构建参数能解释不同二进制为何支持不同模块，但不能代替对这份配置的检查。'],
            ['只附上一次发布后的状态码', '状态码可作已发布业务的回归证据，不能证明新候选配置可加载。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'nginx-request-route', title: '从 Host 推到上游实际收到的路径',
      goal: '先按监听地址和 Host 选 server，再按 URI 选 location，最后判断 proxy_pass 是否替换前缀。',
      notes: [
        '这里只讨论普通 HTTP、同一监听端口、精确 server_name。没有匹配的名称时使用该地址和端口的默认 server。示例没有正则、嵌套 location、rewrite 或内部跳转：精确匹配优先，否则取最长匹配前缀。',
        '在普通前缀 location 中，proxy_pass 带 URI 时，用这个 URI 替换规范化请求路径中匹配 location 的部分；只写上游地址、不带 URI 时，未改写的原请求 URI 传给上游。斜杠在这里是路径的一部分。',
      ],
      sources: [
        { label: 'Nginx：请求如何选择虚拟主机', url: `${docs}http/request_processing.html` },
        { label: 'HTTP 核心模块：location 匹配规则', url: `${docs}http/ngx_http_core_module.html#location` },
        { label: '代理模块：proxy_pass 带与不带 URI', url: `${docs}http/ngx_http_proxy_module.html#proxy_pass` },
      ],
      questions: [
        {
          id: 'nginx-host-check', kind: 'command', stem: '回放中所有 HTTP 请求都发往 127.0.0.1:18080。要验证 edge.academy.test 的精确就绪路由，应选择哪一次请求？',
          evidence: '教学路由表（合成）\ndefault_server → 404\nserver_name edge.academy.test → location = /ready 返回 204；/api/ 转给 catalog_backend；/ 返回首页',
          choices: [
            ['Host: absent.academy.test，路径 /ready', '未配置的名称适合验证默认站点的兜底行为，不会进入目标 server。'],
            ['Host: edge.academy.test，路径 /', '能验证目标首页，但不会命中精确的 /ready。'],
            ['Host: edge.academy.test，路径 /ready', '既选中目标 server，又命中精确 location；这个 204 只能证明 Nginx 本地就绪路由响应。'],
            ['Host: edge.academy.test，路径 /api/item', '这次适合检验经过上游的代理路径，与本地就绪分支不同。'],
          ], answer: 2,
        },
        {
          id: 'nginx-replace-prefix', kind: 'output', stem: '请求已经选中正确的 server。按这份候选配置，上游收到的路径是哪一个？',
          evidence: '合成终端 · 配置摘录\nlocation /api/ { proxy_pass http://catalog_backend/v1/; }\n回放请求路径：/api/item（无参数，无改写）',
          choices: [
            ['/api/item', '如果 proxy_pass 只写上游地址而不带 URI，本例原路径才会保留。'],
            ['/v1/item', '匹配段是 /api/，被 /v1/ 替换，剩余的 item 接在后面。'],
            ['/item', '这是把匹配段替换为根路径 / 的结果；此处替代路径含有 v1/。'],
            ['/v1/api/item', '把原路径整体接在 /v1 后适用于另行设计的拼接规则；这里替换的是已经匹配的前缀。'],
          ], answer: 1,
        },
        {
          id: 'nginx-longest-prefix', kind: 'case', stem: '只在目标 server 新增 location /api/public/，其余仍为 /、/api/ 和 = /ready。无正则或改写。要审核 /api/public/guide 由哪个块处理，应读哪一段？',
          choices: [
            ['location /', '它是首页等未被更长前缀接管的路径的兜底块。'],
            ['location = /ready', '精确块能截获恰为 /ready 的请求，不能按就绪状态挑选其他 URI。'],
            ['location /api/', '它仍处理 /api/item 等路径，但对题中路径不是最长前缀。'],
            ['location /api/public/', '它是本例匹配到的最长前缀；文本中写在 /api/ 之前还是之后不改变结果。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'nginx-log-evidence', title: '一次 502 能说明多少？',
      goal: '用访问日志确认请求结果，用错误日志缩小失败阶段，不凭状态码断言根因。',
      notes: [
        '教学代理路由把访问日志格式限定为 $status 和 $upstream_status：前者是发给客户端的状态，后者记录上游阶段状态；重试时可能有多个值，未选出上游时也可能记为 502。两个字段相同不一定表示收到了上游的 HTTP 响应。',
        'access_log 适合按时间窗和路由统计结果，error_log 记录达到配置级别的诊断消息。题中只给合成计数或分类，用同一目标、时间窗和请求关联标记对照，不导出原始行。',
      ],
      sources: [
        { label: '访问日志：access_log、log_format 与 $status', url: `${docs}http/ngx_http_log_module.html` },
        { label: '错误日志：位置和严重级别', url: `${docs}ngx_core_module.html#error_log` },
        { label: '上游变量：$upstream_status 与无法选择上游的情况', url: `${docs}http/ngx_http_upstream_module.html#var_upstream_status` },
        { label: '代理：连接、响应头等不同失败条件', url: `${docs}http/ngx_http_proxy_module.html#proxy_next_upstream` },
      ],
      questions: [
        {
          id: 'nginx-status-count', kind: 'command', stem: '现在只统计这个站点已完成的代理请求里，最近 20 条有几条返回 502。已有只含两列状态的教学日志，应选哪种取数方式？',
          choices: [
            ['取 access_log 最近 20 条，统计第一列 $status 等于 502 的行数', '统计的是客户端结果；即使某次上游重试后成功，也按最终对客户端的状态计。'],
            ['在 error_log 中统计连接失败消息', '连接失败数适合归类诊断事件；一次请求可能经历多次尝试，不等于返回 502 的请求数。'],
            ['统计第二列中出现过的每个 502', '这适合观察上游尝试，不能直接充当客户端最终失败的次数。'],
            ['记录此刻 /ready 的状态码', '这是本地路由的单点观测，不会重建最近 20 条代理请求的历史。'],
          ], answer: 0,
        },
        {
          id: 'nginx-interpret-502', kind: 'output', stem: '哪一项既利用了现有证据，又没有把猜测写成根因？',
          evidence: '合成终端 · 同一回放请求 A 的脱敏摘要\n访问结果：status=502 upstream_status=502\n错误类别：连接教学上游时被拒绝\n缺项：当时的监听状态、部署记录',
          choices: [
            ['把故障归为所有客户端都使用了错误 Host', 'Host 是落到错误虚拟主机时该查的条件；这里已关联到目标代理路由的连接错误。'],
            ['写成上游应用主动返回 HTTP 502', '检查上游应用回执适合确认其 HTTP 响应；本条摘要显示连接被拒绝，状态字段不证明收到应用响应。'],
            ['记录本次连接尝试被拒绝，请上游负责人核对该时间点的监听与部署', '状态码是结果，关联错误类别把线索缩到连接阶段；端口配置、监听进程等仍需独立证据。'],
            ['把 502 当作上游进程崩溃的证明', '崩溃记录可解释监听消失，但要由进程或部署记录证实，不能从单个状态码倒推。'],
          ], answer: 2,
        },
        {
          id: 'nginx-missing-error', kind: 'case', stem: '同一窗口的访问摘要有三条 502，但手头的错误摘要只有连接失败这一类，计数为零。下一步先补哪项证据？',
          choices: [
            ['补 nginx -v 的版本号', '版本能解释某些选项是否可用，不会指出该请求的诊断消息落在哪里。'],
            ['核对目标路由的 error_log 去向、级别和摘要覆盖的类别', '零只表示这份摘要没有这一类记录；先对齐日志来源与筛选范围，再关联请求。'],
            ['核对上游路径替换的期望值', '路径映射能解释上游收到错误 URI 的问题，但不回答错误摘要是否完整。'],
            ['补最近一次本地就绪请求的成功记录', '就绪回执适合区分本地服务与代理路径；它不补这三次事件的错误证据。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'nginx-reload-handoff', title: '获得审批后，怎样交接一次重载？',
      goal: '区分检查、重载与重启，能从 master 和两代 worker 的行为判断还缺哪些验收证据。',
      notes: [
        '本实例由同一 master 管理，PID 文件固定为前缀下 logs/nginx.pid。只有目标、PID 归属、候选配置、审批窗口及回退方案均核对后，维护者才可请求 reload；它是变更，不是预览。',
        '收到重载信号后，master 检查并尝试应用配置；若无法应用则继续使用旧配置。成功时启动新 worker，旧 worker 不再接新连接，服务完已有客户端后退出。restart 是停止再启动服务，不是这次配置交付的同义词。',
      ],
      sources: [
        { label: 'Nginx 控制：HUP、回退和 worker 交接', url: `${docs}control.html` },
        { label: '命令行：-s reload 与 -t', url: `${docs}switches.html` },
      ],
      questions: [
        {
          id: 'nginx-apply-candidate', kind: 'command', stem: '目标和 PID 已核对，候选版本已冻结，-t 通过，审批只允许在当前窗口平滑应用这份配置。哪项动作符合这张变更单？',
          choices: [
            [check, '这是交付前的检查步骤；重复检查本身不会请求 master 应用变更。'],
            ['重新获取版本号并结束工单', '盘点二进制适合版本交接；这一次验收的对象是配置变更。'],
            ['按完整服务重启流程办理', '重启是另一种生命周期变更，可能中断连接，需要独立的理由和授权。'],
            [reload, '对固定前缀、入口和 PID 所属 master 发出重载请求；随后还要确认请求被接受且业务表现符合预期。'],
          ], answer: 3,
        },
        {
          id: 'nginx-worker-overlap', kind: 'output', stem: '下面是批准重载后的同一实例。哪种解读与进程交接机制一致？',
          evidence: '合成终端 · 进程摘要\n前：master 410；worker 411\n后：master 410；worker 419 正在接收；worker 411 正在优雅退出\n业务验收：待回放',
          choices: [
            ['两代 worker 可短暂并存，仍要检查新配置对应的业务回执', '旧 worker 排空已有客户端，新 worker 接收新连接；进程交接可以成立，但业务验收尚未完成。'],
            ['已经完成一次 master 停止再启动', '完整重启的工单需要检查主进程生命周期；这份回放记录的是同一个 master 的平滑交接。'],
            ['旧 worker 还在，就能证明新配置被拒绝', '拒绝配置时应查 master 的错误诊断；这里已有新 worker 接收，旧 worker 排空是预期现象。'],
            ['新的代理路径已返回预期内容，可以验收', '代理路径验收需要目标请求的响应证据；看进程表只能判断交接阶段。'],
          ], answer: 0,
        },
        {
          id: 'nginx-reload-not-applied', kind: 'case', stem: '维护者成功发出重载请求，但 master 记录「新监听套接字打开失败，保留旧配置」。旧路由仍可用。怎样填写结果？',
          choices: [
            ['记录旧路由可用，直接标记新配置成功', '旧路由回执能证明旧服务仍在，不是候选配置生效的证据。'],
            ['把发送信号的成功状态记作变更验收', '它适合登记操作已发起；后续应用资源的步骤仍可能失败。'],
            ['记录重载未应用、旧配置仍服务，按审批流程排查监听条件后再验证', 'master 的结论直接否定了本次应用成功；保留现状并复核原因，不把 reload 自动升级成 restart。'],
            ['按已完成服务重启来登记恢复', '服务重启的记录用于真正的停启事件；本例 master 放弃新配置，没有这项事件。'],
          ], answer: 2,
        },
      ],
    },
  ],
} satisfies Course;
