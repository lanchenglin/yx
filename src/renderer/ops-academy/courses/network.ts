import type { Course } from '../types.js';

export default {
  id: 'network',
  title: '网络：沿着一次本机请求查证',
  intro: '值班单只涉及一台隔离的 Linux 练习机。接口、域名、端口、证书和回显都是纸面样例，不连接真实服务。假定使用 iproute2、ISC BIND 9 的 dig 和支持 TLS 的 curl；不同发行版可能要另装这些工具。除非特别注明，观察者是普通用户，命令与服务处在同一网络命名空间。',
  lessons: [
    {
      id: 'interface-address',
      title: '核对网卡上实际配置的地址',
      goal: '按已知接口与地址族读取地址，能从前缀长度算出所属网段，并指出接口状态不能替代应用检查。',
      notes: [
        'ip link 看接口本身，ip address 看配置在接口上的地址；-4、-6 分别限定 IPv4、IPv6。一张接口可以有多个地址，也可以没有某个地址族的地址。',
        'IPv4 前缀 /n 表示前 n 位是网络位。接口标志 UP 表示管理上已启用，不是“某个网页可用”；scope host 的回环地址只在本机范围内使用。',
      ],
      sources: [
        { label: 'iproute2：ip-address 的地址族、前缀与作用域', url: 'https://man7.org/linux/man-pages/man8/ip-address.8.html' },
        { label: 'iproute2：ip-link 的接口状态与 show', url: 'https://man7.org/linux/man-pages/man8/ip-link.8.html' },
        { label: 'iproute2：ip 的地址族与输出选项', url: 'https://man7.org/linux/man-pages/man8/ip.8.html' },
      ],
      questions: [
        {
          id: 'select-family', kind: 'command',
          stem: '交接表要求核对已知虚拟接口 desk0 的 IPv4 地址和前缀长度，不要混入其他接口或 IPv6 地址。选哪条只读命令？',
          choices: [
            ['ip link show dev desk0', '能看到链路标志、MTU 和链路层地址，但不列出所需的 IPv4 地址与前缀。'],
            ['ip -6 address show dev desk0', '接口选对了，但 -6 把结果限定为 IPv6。'],
            ['ip -4 address show dev desk0', 'address show 列地址，dev 限定接口，-4 只保留 IPv4；从 inet 后即可读出地址/前缀。'],
            ['ip -4 route show dev desk0', '列出使用该接口的 IPv4 路由；路由前缀不是接口地址清单。'],
          ], answer: 2,
        },
        {
          id: 'prefix', kind: 'output',
          stem: '卡片上要分开填写“接口地址”和“所属 IPv4 网段”。按这段合成输出，应填哪一对？',
          evidence: '$ ip -4 address show dev desk0\n3: desk0: <BROADCAST,UP,LOWER_UP> mtu 1500 state UP\n    inet 192.0.2.46/27 brd 192.0.2.63 scope global desk0',
          choices: [
            ['192.0.2.46；192.0.2.32/27', '/27 剩 5 个主机位，每段有 32 个地址；末字节 46 落在 32–63，网段从 32 开始。'],
            ['192.0.2.46；192.0.2.0/24', '接口地址正确，但把实际的 /27 改成了更大的 /24。'],
            ['192.0.2.63；192.0.2.32/27', '网段正确，.63 却是 brd 标出的广播地址，不是 inet 后的本机地址。'],
            ['192.0.2.32；192.0.2.46/32', '.32 是本段网络号，/32 表示单一主机地址；两者都不是相应栏位要求的值。'],
          ], answer: 0,
        },
        {
          id: 'loopback-state', kind: 'case',
          stem: '队友只附了回环接口的两行，想直接给本机看板标记“健康”。哪句话可以留下？',
          evidence: '$ ip -4 address show dev lo\n1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 state UNKNOWN\n    inet 127.0.0.1/8 scope host lo',
          choices: [
            ['state UNKNOWN 证明回环接口被禁用', 'UNKNOWN 不是管理标志 DOWN；软件回环接口可以同时显示 UNKNOWN 和 UP。'],
            ['lo 已启用并配置了回环地址；看板是否监听还未检查', 'UP 和 inet 行分别提供这两条证据；此命令不查询套接字或应用响应。'],
            ['scope host 表示其他主机也能用该地址访问这里', 'host 是本机作用域；其他主机使用自己的 127.0.0.1，不会指向这台练习机。'],
            ['接口已配置，所以看板返回的一定是 HTTP 200', '接口上有地址不会自动创建监听套接字，更不能决定 HTTP 状态。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'route-lookup',
      title: '问内核一个地址该往哪里走',
      goal: '针对已知本机地址读取一次路由决策，区分本地投递、直连前缀和默认路由，不把路由结果误作连通测试。',
      notes: [
        'ip route show 列出表项，ip route get 让内核对给定目的地址做一次查路，不发送测试包。local 类型的目的地址由本机接收。',
        '在同一路由表内，匹配目的地址的更长前缀优先于较短前缀；default 即 /0。多路由表、策略规则或不同命名空间会改变实际选择，不能只看一张表就下全局结论。',
      ],
      sources: [
        { label: 'iproute2：ip-route 的表、路由类型与 get', url: 'https://man7.org/linux/man-pages/man8/ip-route.8.html' },
      ],
      questions: [
        {
          id: 'ask-kernel', kind: 'command',
          stem: '本机接口配置了 192.0.2.46。要问“本命名空间的内核此刻如何投递发给这个确切地址的包”，且不发包。哪条直接给出这次查路决策？',
          choices: [
            ['ip -4 address show dev desk0', '显示接口配置，可确认地址是否配置，却不是针对目的地址的路由决策。'],
            ['ip -4 route show default', '列出默认路由而不对目的地址查路；本地地址可能根本不走默认路由。'],
            ['ip -4 route show table main', '列出主表所有路由，不等于对这个目的地址应用本机的路由规则和其他表。'],
            ['ip -4 route get 192.0.2.46', '让内核求出到该 IPv4 地址的一次路由结果；get 本身不建立连接，也不发测试包。'],
          ], answer: 3,
        },
        {
          id: 'local-delivery', kind: 'output',
          stem: '看到 dev lo 而不是配置该地址的 desk0，是否抄错了？按输出选解释。',
          evidence: '$ ip -4 route get 192.0.2.46\nlocal 192.0.2.46 dev lo src 192.0.2.46 uid 1000\n    cache <local>',
          choices: [
            ['src 192.0.2.46 是下一跳网关', 'src 表示该路由选取的源地址；下一跳网关通常在 via 后，这里没有 via。'],
            ['这是对本机地址的本地投递，不需要交给外部网关', 'local 是路由类型，dev lo 符合本地投递；它不表示 desk0 没有配置这个地址。'],
            ['uid 1000 是监听这个地址的服务进程 PID', 'uid 是用户编号字段，并非进程编号；此命令没有查询监听者。'],
            ['cache 行表明刚才的 HTTP 请求已经成功', '这是路由查询输出，既没有建立 TCP 连接，也没有 HTTP 响应。'],
          ], answer: 1,
        },
        {
          id: 'specific-prefix', kind: 'case',
          stem: '只做纸面选路，不对目标发包。假定规则已选下列主表、无其他匹配项或本地地址例外。对于网段内的 192.0.2.50，要抄哪一条及其理由？',
          evidence: '$ ip -4 route show table main\ndefault via 192.0.2.33 dev desk0 metric 10\n192.0.2.32/27 dev desk0 proto kernel scope link src 192.0.2.46 metric 100',
          choices: [
            ['default，因为 metric 10 比 100 小', '这里两条的前缀长度不同；默认路由不会凭更低的 metric 抢过匹配的 /27。'],
            ['default，因为它列在第一行', '列印顺序不是选路依据；必须比较目的前缀是否匹配和有多具体。'],
            ['192.0.2.32/27，因为 .50 在其范围内，比 default 更具体', '这个 /27 覆盖 .32–.63，是直连表项；与同时匹配的 /0 相比前缀更长。'],
            ['没有路由，因为两行都没有写出 .50', '前缀代表一组地址，路由表不需要为每个目的地址单列 /32。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'dns-answer',
      title: '区分 DNS 空答案和名字不存在',
      goal: '向题设的本机权威 DNS 明确指定端口、名字和记录类型，并用状态码、答案数与权威区段解释一次空答案。',
      notes: [
        '本关只读一份合成本地权威区台账：DNS 服务在 127.0.0.1:5300，仅提供 desk.test. 区，不递归、不转发。dig 的 @ 地址指服务器，-p 指端口，末尾的点表示绝对域名。',
        'A 查 IPv4，AAAA 查 IPv6。+short 隐去响应头。看完整权威答复：NXDOMAIN 表示名字不存在；若无别名，NOERROR、零答案并带区的 SOA，表示该名字没有所问类型的记录。超时则根本没收到答复。',
      ],
      sources: [
        { label: 'ISC BIND 9：dig 查询参数与输出选项', url: 'https://bind9.readthedocs.io/en/stable/manpages.html#dig-dns-lookup-utility' },
        { label: 'IETF RFC 2308 §2.2：如何辨认 NODATA', url: 'https://datatracker.ietf.org/doc/html/rfc2308#section-2.2' },
        { label: 'Linux 手册：glibc 的 hosts 名称服务顺序', url: 'https://man7.org/linux/man-pages/man5/nsswitch.conf.5.html' },
      ],
      questions: [
        {
          id: 'ask-a', kind: 'command',
          stem: '已知本机权威 DNS 的地址和端口。要查询 board.desk.test. 的 IPv4 记录，保留默认的完整响应头和各区段。下面命令均忽略个人 dig 配置，选哪条？',
          choices: [
            ['dig -r @127.0.0.1 -p 5300 board.desk.test. A +norecurse', '目的服务器、端口、绝对域名及类型都吻合；不请求递归，也没有用 +short 隐去响应头。'],
            ['dig -r @127.0.0.1 -p 5300 board.desk.test. AAAA +norecurse', 'AAAA 是 IPv6 地址记录，不能以此查询代替 A 记录查询。'],
            ['dig -r @127.0.0.1 -p 5300 board.desk.test. A +norecurse +short', '地址与记录类型正确，但 +short 使用简短格式，通常只见答案，不保留所需的响应头。'],
            ['dig -r @127.0.0.1 -p 5300 desk.test. SOA +norecurse', 'SOA 查询区的起始授权记录，名字和类型都不是看板主机的 IPv4 记录。'],
          ], answer: 0,
        },
        {
          id: 'empty-aaaa', kind: 'output',
          stem: '本机关联区不设别名。同一时间查 A 得到 127.0.0.1，查 AAAA 得到以下节选。哪种记录最准确？',
          evidence: ';; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 731\n;; flags: qr aa; QUERY: 1, ANSWER: 0, AUTHORITY: 1, ADDITIONAL: 0\n;; QUESTION SECTION:\n;board.desk.test. IN AAAA\n;; AUTHORITY SECTION:\ndesk.test. 60 IN SOA ns.desk.test. hostmaster.desk.test. 7 60 60 300 60',
          choices: [
            ['权威服务器说这个名字不存在（NXDOMAIN）', '响应码实际是 NOERROR，且同名 A 有答案；不是对名字不存在的权威答复。'],
            ['请求超时，没有服务器回应', '能读到响应头、aa 标志和 SOA，说明已收到一份权威响应。'],
            ['AAAA 的值就是 127.0.0.1', '127.0.0.1 来自 A 查询，是 IPv4 地址；AAAA 响应的 ANSWER 数为 0。'],
            ['名字存在，但此次权威答复没有 AAAA 数据（NODATA）', 'NOERROR、空答案和权威区段中的 SOA 符合此处的否定答复；无此类型记录不等同于无此名字。'],
          ], answer: 3,
        },
        {
          id: 'resolver-path', kind: 'case',
          stem: '同一时刻，本机程序使用 glibc 的主机名解析。简化配置如下，程序得到 127.0.0.2，但显式问本机权威 DNS 得 127.0.0.1。不改配置，怎样解释？',
          evidence: 'nsswitch.conf：hosts: files dns\nhosts 文件：127.0.0.2 board.desk.test\ndig 指定 @127.0.0.1 -p 5300 的 A 答案：127.0.0.1',
          choices: [
            ['dig 必然先查 hosts，因此它读到的是旧文件', '使用服务器 IP 的这次显式 DNS 查询没有通过 glibc 的 hosts 顺序去找被查询名。'],
            ['程序先从 files 命中；显式 dig 读的是 DNS，两者证据不矛盾', '按给定顺序，本机文件成功命中即可返回；直接向指定服务器查询得到的是该服务器的记录。'],
            ['两个地址不同，证明本机 DNS 超时', 'dig 已取得 A 答案，不是超时；不同结果可以来自不同的名称来源。'],
            ['端口 5300 决定了答案只能是 127.0.0.1', '端口选择要联系的 DNS 服务，不规定记录中可以填写哪个 IPv4 地址。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'socket-listen',
      title: '确认看板监听在哪个本地地址',
      goal: '只查看台账所列的本机 TCP 端口，区分本地与对端列，并说明普通用户缺少进程信息时仍能判断什么。',
      notes: [
        'ss 读取本命名空间的套接字表，不会向端口发请求。-l 只看监听，-t 选 TCP，-n 用数字端口，-4 或 -6 限定地址族。',
        'LISTEN 表中 Local Address:Port 才是绑定端；Peer 列的通配符不代表对外监听。-p 尝试补充进程信息，普通账号对别的进程可能看不全。',
      ],
      sources: [
        { label: 'iproute2：ss 的监听选项与 sport 过滤', url: 'https://man7.org/linux/man-pages/man8/ss.8.html' },
        { label: 'Linux 手册：IPv4 的通配与回环地址', url: 'https://man7.org/linux/man-pages/man7/ip.7.html' },
        { label: 'Linux 手册：读取进程文件描述符的权限限制', url: 'https://man7.org/linux/man-pages/man5/proc_pid_fd.5.html' },
      ],
      questions: [
        {
          id: 'listen-filter', kind: 'command',
          stem: '台账只有本机 IPv4 TCP 端口 8443。要专看这个本地端口的监听套接字、按数字显示，不探测其他目标。选哪条？',
          choices: [
            ["ss -4 -lun 'sport = :8443'", '-u 选的是 UDP；即使端口号同为 8443，也不是所需的 TCP 套接字。'],
            ["ss -4 -ltn 'dport = :8443'", 'dport 比较对端端口，不是监听者绑定的本地端口。'],
            ["ss -4 -ltn 'sport = :8443'", '-4、-l、-t、-n 依次限制地址族、状态、协议和显示方式；sport 过滤本地端口。'],
            ["ss -6 -ltn 'sport = :8443'", '协议与端口正确，但 -6 只选 IPv6，不能代替 IPv4 清单。'],
          ], answer: 2,
        },
        {
          id: 'bound-side', kind: 'output',
          stem: '台账需要抄“这一行绑定的位置”，没有要求推断其他套接字。应抄哪条结论？',
          evidence: "$ ss -4 -ltn 'sport = :8443'\nState  Recv-Q Send-Q Local Address:Port Peer Address:Port\nLISTEN 0      128        127.0.0.1:8443       0.0.0.0:*",
          choices: [
            ['这个监听套接字绑定在 IPv4 回环地址 127.0.0.1:8443', 'Local Address:Port 列给出绑定端；Peer 的通配值表示监听时没有固定对端。'],
            ['这个监听套接字绑定到所有 IPv4 接口', '需在 Local 列看到 0.0.0.0 才支持这种描述；此处它在 Peer 列。'],
            ['已经与远端 0.0.0.0 建立连接', 'LISTEN 不是 ESTAB；此处的 Peer 通配值不是一个已连接的远端。'],
            ['看板的证书适用于 127.0.0.1', '套接字表不包含证书或主机名校验信息，不能从绑定 IP 推出证书适用范围。'],
          ], answer: 0,
        },
        {
          id: 'owner-visibility', kind: 'case',
          stem: '普通值班账号使用 -p。截取的行如下，进程列为空。此时交接记录应怎样写？',
          evidence: "$ ss -4 -ltnp 'sport = :8443'\nState  Recv-Q Send-Q Local Address:Port Peer Address:Port Process\nLISTEN 0      128        127.0.0.1:8443       0.0.0.0:*",
          choices: [
            ['没有进程名，因此该端口空闲', '可见的 LISTEN 行已经说明采样时存在监听；进程详情为空不抵消这条证据。'],
            ['进程名应填 desk-board，因为台账这样写', '台账是预期配置，不是此刻归属证据；套接字表这一行没有给出进程名。'],
            ['进程号是 128，可以按此登记', '128 位于 Send-Q 列，不是 PID；不要把队列列当作进程信息。'],
            ['采样时确有监听；本账号从此输出无法确认进程归属', '套接字状态可见，但 -p 的进程信息受权限和采样时机等条件影响，应把归属留作未确认。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'http-tls',
      title: '区分证书校验与 HTTP 方法响应',
      goal: '在给定的回环 HTTPS 服务上保留 URL 名称与证书校验，区分名称不匹配、HTTP 方法不支持和资源不存在。',
      notes: [
        '本关只有已知合成服务 board.desk.test:8443，地址固定为 127.0.0.1。题设提供只读练习 CA 文件；curl -q 放在首位以忽略个人配置，--noproxy 保证请求不经代理。',
        'TLS 先验证信任链和 URL 中的名称，成功后才交换 HTTP 请求/响应。curl -I 发的是 HEAD，不是获取正文的 GET；HTTP 状态行不等于响应正文。',
      ],
      sources: [
        { label: 'curl：--resolve 指定主机与端口的地址', url: 'https://curl.se/docs/manpage.html#--resolve' },
        { label: 'curl：--head 与 HTTP HEAD', url: 'https://curl.se/docs/manpage.html#--head' },
        { label: 'curl：证书的名称、信任链与自定义 CA', url: 'https://curl.se/docs/sslcerts.html' },
        { label: 'IETF RFC 9110 §15.5.6：405 与 Allow', url: 'https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5.6' },
      ],
      questions: [
        {
          id: 'keep-url-name', kind: 'command',
          stem: '模板保留原 URL，只缺“本次解析用 127.0.0.1，不向 DNS 查询”这个参数。哪一项能单独补足它，同时继续按 board.desk.test 校验证书？',
          evidence: "curl -q --noproxy '*' --cacert ./desk-ca.pem -I [待填参数] https://board.desk.test:8443/ready",
          choices: [
            ["-H 'Host: board.desk.test'", '设置 HTTP 请求头，不会为 URL 主机指定连接地址；在 HTTP 之前还要先解析名字并完成 TLS。'],
            ['--resolve board.desk.test:8443:127.0.0.1', '映射精确匹配 URL 的主机与端口，连接地址固定在回环；URL 名未变，TLS 仍按该名校验。'],
            ['--interface lo', '选择本地出接口，不提供目标名字到地址的映射。'],
            ['--connect-timeout 2', '限制连接阶段时长，既不指定地址也不改变解析来源。'],
          ], answer: 1,
        },
        {
          id: 'method-response', kind: 'output',
          stem: '沿用固定回环地址、正确 CA 和原 URL 名的模板，-I 返回以下响应。若要填交接单，哪句话最准确？',
          evidence: 'HTTP/1.1 405 Method Not Allowed\nAllow: GET\nContent-Length: 0',
          choices: [
            ['TLS 验证失败，所以服务没有返回 HTTP', '这里已经读到 HTTP 状态行和响应头；在此 HTTPS 直连场景中，TLS 阶段已完成。'],
            ['资源不存在，状态就是 404', '资源不存在是另一种 HTTP 状态；实际读到的是 405。'],
            ['该资源不接受此次 HEAD，Allow 声明支持 GET；尚未取得 GET 结果', '405 针对请求方法，Allow 提供可用方法；它不承诺另一次 GET 一定成功。'],
            ['GET 成功返回了空正文', '-I 发的是 HEAD，未发 GET；Content-Length 也不能作为一次 GET 成功的证据。'],
          ], answer: 2,
        },
        {
          id: 'name-mismatch', kind: 'case',
          stem: '另一份练习快照已确认 CA 链和有效期正确，证书的名称列表只含 board.desk.test。有人把 URL 改成回环 IP 才遇到下列报错。应优先更正什么？',
          evidence: "URL: https://127.0.0.1:8443/ready\ncurl: (60) SSL: no alternative certificate subject name matches target ipv4 address '127.0.0.1'",
          choices: [
            ['用证书覆盖的 board.desk.test 作 URL 名，仍固定连接到题设回环地址', '证书不含这个 IP 身份；恢复正确服务名并保留本地地址映射，既对准原服务也保留完整校验。'],
            ['登记为 CA 不受信任，重新核对签发机构即可', '题设已确认信任链正确；同一个可信 CA 签出的证书仍必须匹配 URL 名称。'],
            ['把 /ready 改为另一个 HTTP 路径', '证书名称校验发生在发送路径之前；改变路径不会让 IP 出现在证书名称列表。'],
            ['把此次结果登记为 HTTP 503', '给出的是 curl 的 TLS 校验错误，尚未取得 HTTP 状态行，不能代填应用状态。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'layer-by-layer',
      title: '把分层证据写成一条交接结论',
      goal: '对齐时间、目标、地址族与请求方法，找出证据链上尚未验证的一层，并为 503 记录已知事实而不猜根因。',
      notes: [
        '交接时把“解析成什么地址、向哪一族的哪个端口连接、是否通过 TLS、哪种方法访问哪个路径、收到什么状态”分开记录。一层有证据，不能替另一层作答。',
        '本关沿用同一台合成机器上的权威 DNS 和回环看板；不同题是独立快照。使用 --resolve 的请求固定地址，特意不经过 DNS，不能拿它验证名字解析。',
      ],
      sources: [
        { label: 'iproute2：ss 的地址族与监听过滤', url: 'https://man7.org/linux/man-pages/man8/ss.8.html' },
        { label: 'ISC BIND 9：dig 指定 DNS 与查询类型', url: 'https://bind9.readthedocs.io/en/stable/manpages.html#dig-dns-lookup-utility' },
        { label: 'curl：--resolve 的作用范围', url: 'https://curl.se/docs/manpage.html#--resolve' },
        { label: 'IETF RFC 9110 §15.6.4：503 的协议含义', url: 'https://www.rfc-editor.org/rfc/rfc9110.html#section-15.6.4' },
      ],
      questions: [
        {
          id: 'family-gap', kind: 'case',
          stem: '同一分钟的交接单显示：客户端此次只选 ::1:8443，没有回退到 IPv4。队友只贴了下方监听证据。若仅补最直接缺的套接字证据，选哪项？',
          evidence: "$ ss -4 -ltn 'sport = :8443'\nState  Recv-Q Send-Q Local Address:Port Peer Address:Port\nLISTEN 0      128        127.0.0.1:8443       0.0.0.0:*",
          choices: [
            ["再读 ss -4 -ltn 'sport = :8443'", '重复确认 IPv4 仍不能覆盖客户端实际选择的 IPv6 地址族。'],
            ['读取客户端的 HTTP 响应头来确定绑定地址', '响应头属于应用层，不是本地 IPv6 套接字绑定清单；连接不上时甚至没有响应头。'],
            ['只核对接口上是否配置了 ::1', '接口拥有地址不代表 TCP 端口已有监听，仍少一条套接字证据。'],
            ["读 ss -6 -ltn 'sport = :8443'，核对本地绑定地址是否覆盖 ::1", '这次查询直接看缺失的 IPv6 监听；还要读 Local 列，不能只看端口数字。'],
          ], answer: 3,
        },
        {
          id: 'missing-dns', kind: 'command',
          stem: '交接单已有下列一次成功请求。现在只缺“练习机的权威 DNS 在 127.0.0.1:5300 给该名什么 IPv4 答案”的证据，不改任何配置。补哪条？',
          evidence: "$ curl -q --noproxy '*' --resolve board.desk.test:8443:127.0.0.1 --cacert ./desk-ca.pem -I https://board.desk.test:8443/live\nHTTP/1.1 200 OK",
          choices: [
            ['ip -4 route get 127.0.0.1', '查的是内核去往已知地址的路由，不会向权威 DNS 索取 A 记录。'],
            ['dig -r @127.0.0.1 -p 5300 board.desk.test. A +norecurse', '指定了台账上的本机权威 DNS、服务端口、绝对域名和记录类型，正好补足被 --resolve 跳过的查询。'],
            ["ss -4 -ltn 'sport = :8443'", '能说明当时是否监听看板端口，不能给出权威 DNS 中该名的值。'],
            ['重看此前 curl 的 200 状态行', '该 HTTPS 请求是固定地址成功的，不需要 DNS 正常工作，故 200 不能补足 DNS 证据。'],
          ], answer: 1,
        },
        {
          id: 'readiness', kind: 'output',
          stem: '台账要求 GET /ready 返回 200 才算就绪。两条均为同一分钟、直连同一回环进程、使用正确服务名并通过证书校验的请求。交接单该写哪一句？',
          evidence: '10:05:12  GET /live   → HTTP/1.1 200 OK\n10:05:14  GET /ready  → HTTP/1.1 503 Service Unavailable\n                       Retry-After: 30',
          choices: [
            ['10:05 看板完全不可达，第一步应重新定位网卡', '同一目标产生了两份 HTTP 响应；“完全不可达”与已有传输和应用层证据冲突。'],
            ['看板整体就绪，/live 的结果可以覆盖 /ready', '两个路径的问题不同；验收条件明确要求 /ready 返回 200，而它在该时刻返回 503。'],
            ['两次都收到了 HTTP；就绪条件未满足，可对应 10:05:14 查应用记录', '503 表明当时未能处理就绪请求；Retry-After 给出建议等待时间，不说明具体根因或保证恢复。'],
            ['已证实数据库故障，且 30 秒后一定恢复', '503 不指出哪一依赖出了问题；Retry-After 也不是恢复保证，需要同一时段的进一步证据。'],
          ], answer: 2,
        },
      ],
    },
  ],
} satisfies Course;
